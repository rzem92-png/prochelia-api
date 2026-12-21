import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const workflow = await readFile(new URL("../.github/workflows/deploy-candidate-preview-worker-manual.yml", import.meta.url), "utf8");
const generator = await readFile(new URL("../scripts/generate-preview-candidate-config.mjs", import.meta.url), "utf8");
const securityWorkflow = await readFile(new URL("../.github/workflows/v7-security-tests.yml", import.meta.url), "utf8");

test("candidate deployment is manual, exact-SHA and confirmation gated to its dedicated review branch", () => {
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /DEPLOY_CANDIDATE_PREVIEW_ONLY/);
  assert.match(workflow, /github\.ref == 'refs\/heads\/belybuz\/candidate-preview-deploy-sha-20261221'/);
  assert.match(workflow, /source_sha/);
  assert.match(workflow, /pages_preview_origin/);
  assert.match(workflow, /pages_commit_sha/);
  assert.match(workflow, /PAGES_COMMIT_SHA/);
  assert.match(workflow, /pages\/projects\/prochelia\/deployments\?env=preview&per_page=50/);
  assert.match(workflow, /deployment_trigger\.metadata\.commit_hash == \$commit/);
  assert.match(workflow, /refusing candidate deployment/);
  assert.match(workflow, /\.aliases \/\/ \[\]/);
  assert.match(workflow, /Prove source SHA belongs to the approved API candidate branch/);
  assert.match(workflow, /git merge-base --is-ancestor/);
  assert.ok(workflow.includes("belybuz/active-organization-picker-api-20261221"));
  assert.match(workflow, /persist-credentials: true/);
});

test("V7 security CI checks out and proves the exact pull-request source SHA", () => {
  assert.ok(securityWorkflow.includes("github.event.pull_request.head.sha || github.sha"));
  assert.ok(securityWorkflow.includes("EXPECTED_HEAD_SHA: ${{ github.event.pull_request.head.sha || github.sha }}"));
  assert.ok(securityWorkflow.includes("CHECKED_OUT_SHA=$actual"));
  assert.ok(securityWorkflow.includes('test "$actual" = "$EXPECTED_HEAD_SHA"'));
  assert.ok(securityWorkflow.includes("actions/checkout@11d5960a326750d5838078e36cf38b85af677262"));
  assert.ok(securityWorkflow.includes("actions/setup-node@a0853c24544627f65ddf259abe73b1d18a591444"));
});

test("candidate config is SHA-derived and pins only Preview D1 and verified EU R2", () => {
  assert.match(generator, /PREVIEW_SOURCE_SHA/);
  assert.match(generator, /PREVIEW_PAGES_ORIGIN/);
  assert.match(generator, /belybuz-api-candidate-/);
  assert.match(generator, /e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
  assert.match(generator, /04f52830-ef5a-4f17-a640-42bbc2381bba/);
  assert.match(generator, /workers_dev:\s*false/);
  assert.match(generator, /No R2 binding/);
  assert.match(generator, /preview\.r2_buckets !== undefined/);
});

test("dry-run and security tests precede deployment; existing candidate is never overwritten", () => {
  const tests = workflow.indexOf("Run backend contract and security regression suite");
  const dryRun = workflow.indexOf("Validate candidate bundle without deployment");
  const verify = workflow.indexOf("Verify Cloudflare account and unused private candidate name");
  const deploy = workflow.indexOf("Deploy ONLY the new isolated candidate Worker");
  assert.ok(tests >= 0 && dryRun > tests && verify > dryRun && deploy > verify);
  assert.match(workflow, /--dry-run/);
  assert.match(workflow, /Candidate Worker already exists or Worker access failed; refusing overwrite/);
  assert.match(workflow, /no R2 binding/i);
  assert.doesNotMatch(workflow, /d1 migrations apply|wrangler d1 migrations/);
  assert.match(workflow, /No Pages binding changed/);
});

test("checkout and setup actions are pinned to immutable SHAs", () => {
  assert.match(workflow, /actions\/checkout@[0-9a-f]{40}/);
  assert.match(workflow, /actions\/setup-node@[0-9a-f]{40}/);
});

test("candidate config generator rejects invalid inputs and emits isolated bindings", async () => {
  const directory = await mkdtemp(join(tmpdir(), "belybuz-candidate-config-"));
  try {
    await writeFile(join(directory, "wrangler.jsonc"), JSON.stringify({
      name: "prochelia-api",
      d1_databases: [{ binding: "DB", database_id: "04f52830-ef5a-4f17-a640-42bbc2381bba" }]
    }));
    const script = fileURLToPath(new URL("../scripts/generate-preview-candidate-config.mjs", import.meta.url));
    const env = { ...process.env, PREVIEW_SOURCE_SHA: "a".repeat(40), PREVIEW_PAGES_ORIGIN: "https://48523c24.prochelia.pages.dev" };
    const result = spawnSync(process.execPath, [script], { cwd: directory, encoding: "utf8", env });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const generated = JSON.parse(await readFile(join(directory, "wrangler.preview.candidate.generated.json"), "utf8"));
    assert.equal(generated.name, "belybuz-api-candidate-aaaaaaaaaaaa");
    assert.equal(generated.vars.APP_ENV, "preview");
    assert.equal(generated.vars.CORS_ORIGIN, "https://48523c24.prochelia.pages.dev");
    assert.equal(generated.d1_databases[0].database_id, "e3cf167c-37e1-4d72-9ac6-b3e27c14b97f");
    assert.equal(generated.workers_dev, false);
    assert.equal(generated.r2_buckets, undefined);
    assert.notEqual(generated.d1_databases[0].database_id, "04f52830-ef5a-4f17-a640-42bbc2381bba");
    const badOrigin = spawnSync(process.execPath, [script], { cwd: directory, encoding: "utf8", env: { ...env, PREVIEW_PAGES_ORIGIN: "https://example.com" } });
    assert.notEqual(badOrigin.status, 0);
    const badSha = spawnSync(process.execPath, [script], { cwd: directory, encoding: "utf8", env: { ...env, PREVIEW_SOURCE_SHA: "not-a-commit" } });
    assert.notEqual(badSha.status, 0);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
