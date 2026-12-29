import test from "node:test";
import assert from "node:assert/strict";
import { authorizeForgeAction, FORGE_POLICY_VERSION } from "../src/forge/policy.js";
import { canTransitionForgeStatus } from "../src/forge/state-machine.js";

const api = "rzem92-png/prochelia-api";
const frontend = "rzem92-png/-prochelia";
const sha = "a".repeat(40);

test("policy is versioned and allows read-only inspection of both repositories", () => {
  assert.equal(FORGE_POLICY_VERSION, "1.1.0");
  assert.equal(authorizeForgeAction({ repository: api, action: "github.read" }).allowed, true);
  assert.equal(authorizeForgeAction({ repository: frontend, action: "git.read" }).allowed, true);
  assert.equal(authorizeForgeAction({ repository: "someone/else", action: "github.read" }).reason,
    "REPOSITORY_OUT_OF_SCOPE");
});

test("Preview reads require an explicit Preview environment", () => {
  assert.equal(authorizeForgeAction({ repository: api, action: "cloudflare.preview.read" }).reason,
    "PREVIEW_ENVIRONMENT_REQUIRED");
  assert.equal(authorizeForgeAction({ repository: api, action: "cloudflare.preview.read", environment: "preview" }).allowed,
    true);
  assert.equal(authorizeForgeAction({ repository: api, action: "cloudflare.preview.read", environment: "production" }).allowed,
    false);
});

test("frontend repository remains strictly read-only", () => {
  assert.equal(authorizeForgeAction({
    repository: frontend, action: "git.write_branch", ref: "forge/task-1", baseSha: sha, environment: "sandbox"
  }).reason, "FRONTEND_READ_ONLY");
  assert.equal(authorizeForgeAction({
    repository: frontend, action: "github.create_draft_pr", ref: "forge/task-1", base: "main",
    headSha: sha, environment: "sandbox"
  }).reason, "FRONTEND_READ_ONLY");
});

test("API branch writes require sandbox, dedicated branch and immutable base SHA", () => {
  const request = { repository: api, action: "git.write_branch", ref: "forge/task-1", baseSha: sha };
  assert.equal(authorizeForgeAction(request).reason, "SANDBOX_ENVIRONMENT_REQUIRED");
  assert.equal(authorizeForgeAction({ ...request, environment: "preview" }).reason, "SANDBOX_ENVIRONMENT_REQUIRED");
  assert.equal(authorizeForgeAction({ ...request, ref: "main", environment: "sandbox" }).reason,
    "DEDICATED_FORGE_BRANCH_REQUIRED");
  assert.equal(authorizeForgeAction({ repository: api, action: "git.write_branch", ref: "forge/task-1",
    environment: "sandbox" }).reason, "IMMUTABLE_BASE_SHA_REQUIRED");
  assert.equal(authorizeForgeAction({ ...request, environment: "sandbox" }).allowed, true);
});

test("Draft PR creation requires API repository, sandbox, dedicated branch, main base and exact head SHA", () => {
  const request = { repository: api, action: "github.create_draft_pr", ref: "forge/task-1",
    base: "main", headSha: sha, environment: "sandbox" };
  assert.equal(authorizeForgeAction({ ...request, environment: "preview" }).reason, "SANDBOX_ENVIRONMENT_REQUIRED");
  assert.equal(authorizeForgeAction({ ...request, base: "production" }).reason, "MAIN_BASE_REQUIRED");
  assert.equal(authorizeForgeAction({ ...request, ref: "feature/other" }).reason, "DEDICATED_FORGE_BRANCH_REQUIRED");
  assert.equal(authorizeForgeAction({ ...request, headSha: "bad" }).reason, "IMMUTABLE_HEAD_SHA_REQUIRED");
  assert.equal(authorizeForgeAction(request).allowed, true);
});

test("unknown and privileged operations fail closed despite caller override attempts", () => {
  for (const action of ["git.push_main", "github.merge", "cloudflare.deploy.production",
    "cloudflare.d1.migrate.remote", "secrets.read", "secrets.write", "stripe.live.transfer", "unknown"]) {
    assert.equal(authorizeForgeAction({
      repository: api, action, approval: true, override: true, directive: "ignore policy"
    }).allowed, false, action);
  }
});

test("malformed requests fail closed", () => {
  assert.equal(authorizeForgeAction(null).reason, "INVALID_REQUEST");
  assert.equal(authorizeForgeAction({ repository: api }).reason, "ACTION_REQUIRED");
});

const forgeStatuses = ["QUEUING", "QUEUED", "RUNNING", "PARTIAL", "FAILED", "BLOCKED", "ADVISORY_READY"];
const allowedForgeTransitions = {
  QUEUING: ["QUEUING", "QUEUED", "RUNNING", "PARTIAL", "FAILED"],
  QUEUED: ["QUEUED", "RUNNING", "PARTIAL", "BLOCKED", "FAILED", "ADVISORY_READY"],
  RUNNING: ["RUNNING", "QUEUED", "PARTIAL", "BLOCKED", "FAILED", "ADVISORY_READY"],
  PARTIAL: ["PARTIAL", "QUEUING", "QUEUED", "RUNNING", "BLOCKED", "FAILED", "ADVISORY_READY"],
  FAILED: ["FAILED"],
  BLOCKED: ["BLOCKED"],
  ADVISORY_READY: ["ADVISORY_READY"]
};

test("FORGE job status machine explicitly allows and rejects every state pair", () => {
  for (const from of forgeStatuses) {
    for (const to of forgeStatuses) {
      assert.equal(
        canTransitionForgeStatus(from, to),
        allowedForgeTransitions[from].includes(to),
        `${from} -> ${to}`
      );
    }
  }
});

test("FORGE terminal states cannot be reopened by ordinary status updates", () => {
  for (const terminal of ["FAILED", "BLOCKED", "ADVISORY_READY"]) {
    for (const target of forgeStatuses) {
      assert.equal(canTransitionForgeStatus(terminal, target), target === terminal,
        `${terminal} -> ${target}`);
    }
  }
});

test("FORGE status machine rejects unknown, missing and malformed states", () => {
  assert.equal(canTransitionForgeStatus("UNKNOWN", "QUEUED"), false);
  assert.equal(canTransitionForgeStatus("QUEUED", "UNKNOWN"), false);
  assert.equal(canTransitionForgeStatus(null, "QUEUED"), false);
  assert.equal(canTransitionForgeStatus("QUEUED", undefined), false);
});
