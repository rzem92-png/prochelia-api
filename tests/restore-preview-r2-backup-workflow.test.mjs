import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/restore-preview-r2-backup-isolated-test.yml", import.meta.url), "utf8");
const backupWorkflow = await readFile(new URL("../.github/workflows/backup-preview-d1-split-r2-eu.yml", import.meta.url), "utf8");

test("Restore dispatch names the locked EU Preview bucket and split schema/data objects", () => {
  assert.ok(workflow.includes("R2_BUCKET: prochelia-preview-backups-eu-locked"));
  assert.ok(!workflow.includes("bucket Preview EU v2"));
});

test("Preview R2 restore is manually gated to the isolated validation branch", () => {
  assert.ok(workflow.includes("github.ref == 'refs/heads/belybuz/restore-validation-lab-eu-20261218'"));
  assert.ok(workflow.includes("RESTORE_PREVIEW_R2_TO_ISOLATED_TEST_ONLY"));
});

test("Restore source is pinned to the EU Preview D1 and matching R2 object prefix", () => {
  assert.ok(workflow.includes("SOURCE_DB_NAME: prochelia-preview-eu-2026-11-17"));
  assert.ok(workflow.includes("PREVIEW_DB_ID: e3cf167c-37e1-4d72-9ac6-b3e27c14b97f"));
  assert.ok(workflow.includes("preview-d1/prochelia-preview-eu-2026-11-17"));
  assert.ok(workflow.includes("R2_BUCKET: prochelia-preview-backups-eu-locked"));
  assert.ok(!workflow.includes("prochelia-preview-db"));
  assert.ok(!workflow.includes("6adb95e5-e542-4bec-9008-fbea01042305"));
});

test("Both source and isolated restore D1 identities and EU jurisdictions are checked", () => {
  assert.ok(workflow.includes("source-d1.json"));
  assert.ok(workflow.includes("restore-d1.json"));
  assert.ok(workflow.includes('result.jurisdiction == "eu"'));
  assert.ok(workflow.includes("RESTORE_DB_NAME: belybuz-nexus-supra-lab-eu"));
  assert.ok(workflow.includes("RESTORE_DB_ID: 55057609-8c35-4d11-a350-49faf24266a0"));
  assert.ok(workflow.includes("RESTORE_DB_ID") && workflow.includes("PRODUCTION_DB_ID"));
  assert.ok(workflow.includes("RESTORE_DB_ID") && workflow.includes("PREVIEW_DB_ID"));
});

test("Restore validates encryption, checksum and SQLite integrity before remote writes", () => {
  assert.ok(workflow.includes("gpg --batch"));
  assert.ok(workflow.includes("sha256sum"));
  assert.ok(workflow.includes("PRAGMA integrity_check"));
  assert.ok(workflow.includes("PRAGMA foreign_key_check"));
  assert.ok(workflow.indexOf("Decrypt, verify checksum and test local SQLite restoration") < workflow.indexOf("Restore only into the isolated D1 database"));
});

test("Isolated restore target must be empty and is checked after restoration", () => {
  assert.ok(workflow.includes("Confirm isolated restore database is empty before any remote write"));
  assert.ok(workflow.includes("pre-restore.json"));
  assert.ok(workflow.includes("PRAGMA quick_check"));
  assert.ok(workflow.includes("migration_count"));
});

test("Restore workflow pins third-party actions and restricts the generated object key format", () => {
  assert.match(workflow, /actions\/checkout@[0-9a-f]{40}/);
  assert.match(workflow, /actions\/setup-node@[0-9a-f]{40}/);
  assert.ok(workflow.includes("[0-9]{4}/[0-9]{2}/[0-9]{2}"));
});

test("Post-restore checks parse Wrangler JSON explicitly and fail closed", () => {
  assert.ok(workflow.includes("quick_check is not proven healthy"));
  assert.ok(workflow.includes("foreign_key_check is not proven clean"));
  assert.ok(workflow.includes("len(valid) != 1"));
  assert.ok(!workflow.includes("select(has("));
});

test("Split backup is gated to the isolated branch and exact confirmation code", () => {
  assert.ok(backupWorkflow.includes("workflow_dispatch:"));
  assert.ok(backupWorkflow.includes("github.ref == 'refs/heads/belybuz/restore-validation-lab-eu-20261218'"));
  assert.ok(backupWorkflow.includes("inputs.confirm_preview_backup == 'BACKUP_PREVIEW_TO_R2_EU'"));
});

test("Split backup pins only the EU Preview D1 and rejects the production database", () => {
  assert.ok(backupWorkflow.includes("EXPECTED_DB_NAME: prochelia-preview-eu-2026-11-17"));
  assert.ok(backupWorkflow.includes("EXPECTED_DB_ID: e3cf167c-37e1-4d72-9ac6-b3e27c14b97f"));
  assert.ok(backupWorkflow.includes("FORBIDDEN_PRODUCTION_DB_ID: 04f52830-ef5a-4f17-a640-42bbc2381bba"));
  assert.ok(backupWorkflow.includes('d["database_id"]=="e3cf167c-37e1-4d72-9ac6-b3e27c14b97f"'));
  assert.ok(backupWorkflow.includes('d["migrations_dir"]=="migrations-preview-canonical"'));
});

test("Split backup exports schema and data separately and validates schema-first restore", () => {
  assert.ok(backupWorkflow.includes("--no-data"));
  assert.ok(backupWorkflow.includes("--no-schema"));
  assert.ok(backupWorkflow.indexOf("--no-data") < backupWorkflow.indexOf("--no-schema"));
  assert.ok(backupWorkflow.includes(' < "$RUNNER_TEMP/prochelia-r2/schema.sql"'));
  assert.ok(backupWorkflow.includes(' < "$RUNNER_TEMP/prochelia-r2/data.sql"'));
  assert.ok(backupWorkflow.includes("PRAGMA integrity_check"));
  assert.ok(backupWorkflow.includes("PRAGMA foreign_key_check"));
});

test("Split backup encrypts both parts and verifies downloaded roundtrip checksums", () => {
  assert.ok(backupWorkflow.includes("--cipher-algo AES256"));
  assert.ok(backupWorkflow.includes("R2_PREFIX.$part.sql.gpg"));
  assert.ok(backupWorkflow.includes("roundtrip.$part.sql.gpg"));
  assert.ok(backupWorkflow.includes('test "$actual" = "$expected"'));
  assert.ok(backupWorkflow.includes("cmp "));
  assert.ok(backupWorkflow.includes("GITHUB_STEP_SUMMARY"));
  assert.ok(backupWorkflow.includes("$R2_PREFIX.schema.sql.gpg"));
  assert.ok(backupWorkflow.includes("$R2_PREFIX.data.sql.gpg"));
});

test("Split backup verifies EU jurisdiction before any export and uses pinned action SHAs", () => {
  assert.ok(backupWorkflow.includes("cf-r2-jurisdiction: eu"));
  assert.ok(backupWorkflow.includes('result.jurisdiction == "eu"'));
  assert.match(backupWorkflow, /actions\/checkout@[0-9a-f]{40}/);
  assert.match(backupWorkflow, /actions\/setup-node@[0-9a-f]{40}/);
});

test("Split backup does not expose encryption or access secrets in logs", () => {
  assert.ok(backupWorkflow.includes("Required secret missing"));
  assert.ok(backupWorkflow.includes("Check shape early without ever printing secret values"));
  assert.ok(!backupWorkflow.includes("echo \"$BACKUP_ENCRYPTION_KEY\""));
  assert.ok(!backupWorkflow.includes("echo \"$AWS_SECRET_ACCESS_KEY\""));
});
