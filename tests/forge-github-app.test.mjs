import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { FORGE_GITHUB_APP_POLICY, validateForgeGitHubWrite, forgeGitHubReadRepository, forgeGitHubCreateBranch, forgeGitHubPutFile } from "../src/forge/github-app.js";
const repo = "rzem92-png/prochelia-api";
const sha = "a".repeat(40);
const branch = "forge/test-task";
test("adapter is pinned to the API repository and least-privilege permissions", () => {
  assert.equal(FORGE_GITHUB_APP_POLICY.repository, repo);
  assert.deepEqual(FORGE_GITHUB_APP_POLICY.permissions, { contents: "write", pull_requests: "write", metadata: "read" });
  assert.equal(FORGE_GITHUB_APP_POLICY.merge, false);
  assert.equal(FORGE_GITHUB_APP_POLICY.production, false);
});
test("only dedicated FORGE branches from immutable SHAs can be created", () => {
  assert.deepEqual(validateForgeGitHubWrite({ repository: repo, operation: "create_branch", branch, baseSha: sha }), { allowed: true });
  for (const invalid of ["main", "release/prod", "feature/test", "../forge/x"]) assert.equal(validateForgeGitHubWrite({ repository: repo, operation: "create_branch", branch: invalid, baseSha: sha }).allowed, false);
  assert.equal(validateForgeGitHubWrite({ repository: repo, operation: "create_branch", branch, baseSha: "not-a-sha" }).allowed, false);
});
test("file writes reject sensitive paths and require expected branch HEAD", () => {
  for (const path of [".github/workflows/deploy.yml", ".github/actions/release/action.yml", "wrangler.jsonc", ".dev.vars", "migrations/0001.sql", "src/auth/session.js", "src/auth.js", "src/session.js", "src/identity.js", "src/payments/settlement.js", "src/stripe.js", "src/billing.ts", "src/finance.js", "src/permissions.ts", "secrets/private.pem", "package-lock.json"]) {
    assert.equal(validateForgeGitHubWrite({ repository: repo, operation: "put_file", branch, path, expectedHeadSha: sha }).allowed, false, path);
  }
  assert.equal(validateForgeGitHubWrite({ repository: repo, operation: "put_file", branch, path: "src/feature.js", expectedHeadSha: sha }).allowed, true);
  assert.equal(validateForgeGitHubWrite({ repository: repo, operation: "put_file", branch, path: "src/feature.js", expectedHeadSha: "" }).allowed, false);
});
test("draft PR creation is restricted to main and dedicated branches", () => {
  assert.equal(validateForgeGitHubWrite({ repository: repo, operation: "create_draft_pr", branch, base: "main", draft: true }).allowed, true);
  assert.equal(validateForgeGitHubWrite({ repository: repo, operation: "create_draft_pr", branch, base: "production", draft: true }).allowed, false);
  assert.equal(validateForgeGitHubWrite({ repository: repo, operation: "create_draft_pr", branch, base: "main", draft: false }).allowed, false);
});
test("other repositories, unknown operations, merge and deploy are denied", () => {
  for (const operation of ["merge", "deploy", "delete_branch", "change_permissions", "read_secret"]) assert.equal(validateForgeGitHubWrite({ repository: repo, operation, branch, base: "main", draft: true }).allowed, false);
  assert.equal(validateForgeGitHubWrite({ repository: "another-owner/another-repo", operation: "create_branch", branch, baseSha: sha }).allowed, false);
});
test("missing App installation credentials fail closed without network access", async () => {
  await assert.rejects(() => forgeGitHubReadRepository({}), /FORGE_GITHUB_APP_NOT_CONFIGURED/);
  await assert.rejects(() => forgeGitHubCreateBranch({}, { branch, baseSha: sha }), /FORGE_GITHUB_APP_NOT_CONFIGURED/);
});

test("GitHub App JWT accepts a PKCS1 RSA key and scopes the installation token", async () => {
  const { privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs1", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" }
  });
  const calls = [];
  const env = {
    FORGE_GITHUB_APP_ID: "123456",
    FORGE_GITHUB_INSTALLATION_ID: "987654",
    FORGE_GITHUB_PRIVATE_KEY: privateKey,
    FORGE_GITHUB_FETCH: async (url, init) => {
      calls.push({ url: String(url), init });
      if (String(url).includes("/access_tokens")) {
        return new Response(JSON.stringify({ token: "ghs-test-installation-token", expires_at: "2026-12-27T23:00:00Z" }), { status: 201 });
      }
      return new Response(JSON.stringify({ full_name: repo }), { status: 200 });
    }
  };
  const result = await forgeGitHubReadRepository(env);
  assert.equal(result.full_name, repo);
  assert.equal(calls.length, 2);
  const jwt = calls[0].init.headers.authorization.slice("Bearer ".length);
  const payload = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString("utf8"));
  assert.equal(payload.iss, "123456");
  assert.ok(payload.exp > payload.iat);
  const request = JSON.parse(calls[0].init.body);
  assert.deepEqual(request.repository_names, ["prochelia-api"]);
  assert.deepEqual(request.permissions, { contents: "write", pull_requests: "write", metadata: "read" });
  assert.equal(calls[1].init.headers.authorization, "Bearer ghs-test-installation-token");
});

test("GitHub file writer refuses a stale branch before creating any blob", async () => {
  const { privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs1", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" }
  });
  const calls = [];
  const env = {
    FORGE_GITHUB_APP_ID: "123456",
    FORGE_GITHUB_INSTALLATION_ID: "987654",
    FORGE_GITHUB_PRIVATE_KEY: privateKey,
    FORGE_GITHUB_FETCH: async (url, init) => {
      calls.push({ url: String(url), init });
      if (String(url).includes("/access_tokens")) {
        return new Response(JSON.stringify({ token: "ghs-test-token", expires_at: "2026-12-27T23:00:00Z" }), { status: 201 });
      }
      return new Response(JSON.stringify({ object: { sha: "b".repeat(40) } }), { status: 200 });
    }
  };
  await assert.rejects(() => forgeGitHubPutFile(env, {
    branch, path: "src/feature.js", content: "export const safe = true;",
    message: "test stale write", expectedHeadSha: sha
  }), /FORGE_GITHUB_STALE_HEAD/);
  assert.equal(calls.filter(call => call.url.includes("/access_tokens")).length, 1);
  assert.equal(calls.length, 2, "stale branch must be rejected before blob/tree/commit writes");
});

test("GitHub file writer uses a non-forced compare-and-swap ref update", async () => {
  const { privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs1", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" }
  });
  const calls = [];
  const commitSha = "c".repeat(40);
  const env = {
    FORGE_GITHUB_APP_ID: "123456",
    FORGE_GITHUB_INSTALLATION_ID: "987654",
    FORGE_GITHUB_PRIVATE_KEY: privateKey,
    FORGE_GITHUB_FETCH: async (url, init) => {
      const target = String(url);
      calls.push({ url: target, init });
      if (target.includes("/access_tokens")) {
        return new Response(JSON.stringify({ token: "ghs-test-token", expires_at: "2026-12-27T23:00:00Z" }), { status: 201 });
      }
      if (target.endsWith("/git/ref/heads/" + branch)) {
        return new Response(JSON.stringify({ object: { sha: init.method === "PATCH" ? commitSha : sha } }), { status: 200 });
      }
      if (target.endsWith("/git/commits/" + sha)) return new Response(JSON.stringify({ tree: { sha: "d".repeat(40) } }), { status: 200 });
      if (target.endsWith("/git/blobs")) return new Response(JSON.stringify({ sha: "e".repeat(40) }), { status: 201 });
      if (target.endsWith("/git/trees")) return new Response(JSON.stringify({ sha: "f".repeat(40) }), { status: 201 });
      if (target.endsWith("/git/commits") && init.method === "POST") return new Response(JSON.stringify({ sha: commitSha }), { status: 201 });
      throw new Error("Unexpected GitHub request: " + target);
    }
  };
  const result = await forgeGitHubPutFile(env, {
    branch, path: "src/feature.js", content: "export const safe = true;",
    message: "test compare-and-swap", expectedHeadSha: sha
  });
  assert.equal(result.commit_sha, commitSha);
  const update = calls.find(call => call.init.method === "PATCH" && call.url.endsWith("/git/ref/heads/" + branch));
  assert.ok(update);
  assert.equal(JSON.parse(update.init.body).force, false);
  const commitCall = calls.find(call => call.url.endsWith("/git/commits") && call.init.method === "POST");
  assert.deepEqual(JSON.parse(commitCall.init.body).parents, [sha]);
});
