import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/belybuz-preview-tenant-rollout.yml", import.meta.url), "utf8");
const candidateBranch = "belybuz/fix-preview-rollout-pin-20261214";
const reviewedBase = "c909a5d9ef6519f7122b27f12c86657e144f11fe";

test("guarded Preview tenant rollout uses one consistent candidate branch gate", () => {
  assert.match(workflow, new RegExp("github\\.ref == 'refs/heads/" + candidateBranch.replaceAll("/", "\\/") + "'"));
  assert.match(workflow, new RegExp('test "\\$GITHUB_REF" = "refs/heads/' + candidateBranch.replaceAll("/", "\\/") + '"'));
  assert.doesNotMatch(workflow, /test "\\$GITHUB_REF" = "refs\/heads\/belybuz\/tenant-nullable-schema-20261213"/);
});

test("rollout candidate parent is the reviewed PR base and the changed-file allowlist is exact", () => {
  assert.ok(workflow.includes("CANDIDATE_PARENT_SHA: " + reviewedBase));
  const exactAllowlist = "' .github/workflows/belybuz-preview-tenant-rollout.yml'";
  const expectedPaths = [
    ".github/workflows/belybuz-preview-tenant-rollout.yml",
    ".github/workflows/deploy-preview-worker-manual.yml",
    ".github/workflows/v7-security-tests.yml",
    "scripts/generate-preview-wrangler-config.mjs",
    "tests/belybuz-preview-tenant-rollout.test.mjs",
    "tests/deploy-preview-workflow.test.mjs"
  ];
  const expectedLine = "expected=\"$(printf '%s\\n' " + expectedPaths.map(p => "'" + p + "'").join(" ") + ")\"";
  assert.ok(workflow.includes(expectedLine), "rollout must compare exactly the six files in the reviewed PR diff");
});
