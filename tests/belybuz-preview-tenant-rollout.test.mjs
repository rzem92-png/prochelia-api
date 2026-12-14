import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/belybuz-preview-tenant-rollout.yml", import.meta.url), "utf8");
const candidateBranch = "belybuz/fix-preview-rollout-pin-20261214";
const reviewedBase = "c909a5d9ef6519f7122b27f12c86657e144f11fe";

test("guarded Preview tenant rollout uses one consistent candidate branch gate", () => {
  assert.match(workflow, new RegExp("github\\.ref == 'refs/heads/" + candidateBranch.replaceAll("/", "\\/") + "'"));
  assert.match(workflow, new RegExp('test "\\$GITHUB_REF" = "refs/heads/' + candidateBranch.replaceAll("/", "\\/") + '"'));
  assert.doesNotMatch(workflow, /test "\\$GITHUB_REF" = "refs\\/heads\\/belybuz\\/tenant-nullable-schema-20261213"/);
});

test("rollout candidate parent is the reviewed PR base and the changed-file allowlist is exact", () => {
  assert.ok(workflow.includes("CANDIDATE_PARENT_SHA: " + reviewedBase));
  const expectedPaths = [
    ".github/workflows/belybuz-preview-tenant-rollout.yml",
    ".github/workflows/deploy-preview-worker-manual.yml",
    ".github/workflows/v7-security-tests.yml",
    "scripts/generate-preview-wrangler-config.mjs",
    "tests/belybuz-preview-tenant-rollout.test.mjs",
    "tests/deploy-preview-workflow.test.mjs"
  ];
  const expectedLine = "expected=\"$(printf '%s\\\\n' " + expectedPaths.map(p => "'" + p + "'").join(" ") + ")\"";
  assert.ok(workflow.includes(expectedLine), "rollout must compare exactly the six files in the reviewed PR diff");
});

test("EU R2 buckets must already exist in the EU jurisdiction; rollout must not create them", () => {
  assert.match(workflow, /cf-r2-jurisdiction: eu/);
  assert.match(workflow, /result\\.jurisdiction == "eu"/);
  assert.match(workflow, /R2_BUCKET: belybuz-preview-d1-backups-eu/);
  assert.match(workflow, /R2_WORKER_BUCKET: belybuz-preview-worker-backups-eu/);
  assert.doesNotMatch(workflow, /-X POST[^\\n]*\\/r2\\/buckets/);
});

test("backup round-trip and local restore must pass before any remote migration or deploy", () => {
  const verifyBuckets = workflow.indexOf("Verify Cloudflare identity and EU resource jurisdictions");
  const exportD1 = workflow.indexOf("Export Preview D1 and verify local restore");
  const backup = workflow.indexOf("Encrypt and upload pre-migration backup to EU R2");
  const decrypt = workflow.indexOf("independently restored from EU R2");
  const migrate = workflow.indexOf("Apply only the two pending tenant migrations to Preview D1");
  const deploy = workflow.indexOf("Deploy only the Preview Worker");
  assert.ok(verifyBuckets >= 0 && exportD1 > verifyBuckets);
  assert.ok(backup > exportD1 && decrypt > backup);
  assert.ok(migrate > decrypt && deploy > migrate);
  assert.match(workflow, /PRAGMA integrity_check/);
  assert.match(workflow, /PRAGMA foreign_key_check/);
  assert.match(workflow, /cmp "\$RUNNER_TEMP\\/belybuz-preview\\/preview\\.sql\\.gpg"/);
  assert.match(workflow, /roundtrip\\.sql/);
});
