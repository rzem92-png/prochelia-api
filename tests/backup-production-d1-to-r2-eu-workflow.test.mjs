import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/backup-production-d1-to-r2-eu.yml", import.meta.url), "utf8");

test("Production backup is dispatch-only and requires exact main-branch confirmation", () => {
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /confirm_production_backup:/);
  assert.match(workflow, /BACKUP_PRODUCTION_D1_TO_R2_EU/);
  assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
  assert.match(workflow, /inputs\.confirm_production_backup == 'BACKUP_PRODUCTION_D1_TO_R2_EU'/);
  assert.doesNotMatch(workflow, /^\s*(pull_request|push):/m);
});

test("Production backup pins the exact Production D1 and dedicated EU R2 bucket, excluding Preview", () => {
  assert.match(workflow, /EXPECTED_ACCOUNT_ID: f2a79e9fa41566a8ec80fb24c02c60eb/);
  assert.match(workflow, /EXPECTED_DB_NAME: prochelia-db/);
  assert.match(workflow, /EXPECTED_DB_ID: 04f52830-ef5a-4f17-a640-42bbc2381bba/);
  assert.match(workflow, /FORBIDDEN_PREVIEW_DB_ID: e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
  assert.match(workflow, /R2_BUCKET: belybuz-production-backups-eu/);
  assert.match(workflow, /cf-r2-jurisdiction: eu/);
  assert.match(workflow, /\.result\.jurisdiction == "eu"/);
  assert.match(workflow, /\.result\.running_in_region == "WEUR"/);
  assert.match(workflow, /\.result\.jurisdiction == "eu"/);
  assert.match(workflow, /observed jurisdiction=default/);
  assert.match(workflow, /test "\$EXPECTED_DB_ID" != "\$FORBIDDEN_PREVIEW_DB_ID"/);
});

test("Production backup validates secrets and R2 credential shape without printing secret values", () => {
  assert.match(workflow, /BACKUP_ENCRYPTION_KEY/);
  assert.match(workflow, /R2_EU_ACCESS_KEY_ID/);
  assert.match(workflow, /R2_EU_SECRET_ACCESS_KEY/);
  assert.match(workflow, /access_key_length=.*\$\{#AWS_ACCESS_KEY_ID\}/);
  assert.match(workflow, /-ne 32/);
  assert.match(workflow, /never printing secret values|without ever printing secret values/i);
});

test("Production backup exports read-only, validates local SQLite, encrypts AES-256 and verifies R2 round-trip", () => {
  assert.match(workflow, /wrangler@4 d1 export "\$EXPECTED_DB_NAME" --remote/);
  assert.match(workflow, /PRAGMA integrity_check/);
  assert.match(workflow, /PRAGMA foreign_key_check/);
  assert.match(workflow, /cipher-algo AES256/);
  assert.match(workflow, /sha256sum/);
  assert.match(workflow, /aws s3 cp/);
  assert.match(workflow, /Download backup and verify encryption\/checksum/);
  assert.match(workflow, /gpg .*--decrypt/);
  assert.match(workflow, /roundtrip-validation\.sqlite/);
  assert.match(workflow, /roundtrip_foreign_keys/);
});

test("Production backup workflow cannot deploy, apply migrations, or write to D1", () => {
  assert.doesNotMatch(workflow, /wrangler@4 deploy/);
  assert.doesNotMatch(workflow, /wrangler@4 d1 migrations apply/);
  assert.doesNotMatch(workflow, /wrangler@4 d1 execute/);
  assert.doesNotMatch(workflow, /DROP TABLE|DELETE FROM|UPDATE\s+\w+\s+SET|INSERT INTO/i);
});

test("Production backup pins GitHub actions to immutable commit SHAs", () => {
  assert.match(workflow, /actions\/checkout@[0-9a-f]{40}/);
  assert.match(workflow, /actions\/setup-node@[0-9a-f]{40}/);
});
