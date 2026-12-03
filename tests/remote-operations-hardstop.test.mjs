import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflows = [
  ".github/workflows/apply-preview-d1-migrations.yml",
  ".github/workflows/backup-preview-d1-to-r2-eu.yml",
  ".github/workflows/backup-preview-d1.yml",
  ".github/workflows/backup-production-d1-to-r2.yml",
  ".github/workflows/deploy-preview-worker-manual.yml",
  ".github/workflows/restore-preview-d1-test-v2.yml",
  ".github/workflows/restore-preview-d1-test.yml",
  ".github/workflows/restore-preview-r2-backup-isolated-test.yml",
  ".github/workflows/restore-production-backup-isolated-test.yml",
  ".github/workflows/provision-preview-r2-eu.yml",
  ".github/workflows/deploy-supra-preview-manual.yml",
  ".github/workflows/preview-directory-e2e-acceptance.yml",
  ".github/workflows/compare-preview-test-d1-readonly.yml",
  ".github/workflows/verify-restore-v2-integrity.yml",
  ".github/workflows/verify-restored-d1-test.yml"
];

for (const path of workflows) {
  test(`${path} refuses unqualified remote operations or data exports`, async () => {
    const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8");
    assert.match(source, /HARD STOP/);
    assert.match(source, /workflow_dispatch:/);
    assert.match(source, /exit 1/);
    assert.match(source, /permissions:\n  contents: read/);
    assert.doesNotMatch(source, /secrets\.|CLOUDFLARE_API_TOKEN|wrangler|curl\s|aws s3|d1 execute|r2 bucket create|push:|pull_request(?:_target)?:|workflow_run:|repository_dispatch:|workflow_call:|schedule:/i);
    assert.doesNotMatch(source, /^\s*uses:/m, "hard-stop workflows must not execute third-party actions");
  });
}
