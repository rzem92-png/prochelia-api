import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const nexus = await readFile(new URL("../.github/workflows/deploy-nexus-supra-preview.yml", import.meta.url), "utf8");
const backup = await readFile(new URL("../.github/workflows/backup-preview-d1-to-r2-eu.yml", import.meta.url), "utf8");
const restore = await readFile(new URL("../.github/workflows/restore-preview-r2-backup-isolated-test.yml", import.meta.url), "utf8");

function bucketFrom(workflow) {
  const match = workflow.match(/R2_BUCKET: ([a-z0-9-]+)/);
  assert.ok(match, "workflow must declare an explicit R2 bucket");
  return match[1];
}

test("NEXUS Preview deployment checks the exact backup/restore R2 bucket", () => {
  const expected = bucketFrom(backup);
  assert.equal(bucketFrom(restore), expected);
  assert.ok(nexus.includes(`/r2/buckets/${expected}`));
  assert.ok(nexus.includes(`.result.name == "${expected}"`));
  assert.match(nexus, /cf-r2-jurisdiction: eu/);
  assert.match(nexus, /\.result\.jurisdiction == "eu"/);
  assert.doesNotMatch(nexus, /belybuz-preview-backups-eu/);
});

test("NEXUS deployment remains manual, exact-confirmation gated and Preview-only", () => {
  assert.match(nexus, /workflow_dispatch:/);
  assert.match(nexus, /github\.event_name == 'workflow_dispatch'/);
  assert.match(nexus, /github\.ref == 'refs\/heads\/main'/);
  assert.match(nexus, /DEPLOY_NEXUS_SUPRA_PREVIEW_ONLY/);
  assert.match(nexus, /belybuz-nexus-supra-preview/);
  assert.match(nexus, /APP_ENV.*preview/);
  assert.match(nexus, /Production D1 is forbidden/);
});
