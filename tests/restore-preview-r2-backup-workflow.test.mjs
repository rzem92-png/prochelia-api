import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/restore-preview-r2-backup-isolated-test.yml", import.meta.url), "utf8");
const guardScript = await readFile(new URL("../scripts/verify_empty_restore_target.py", import.meta.url), "utf8");

test("Restore dispatch restricts bucket selection to the two approved EU backup buckets", () => {
  assert.ok(workflow.includes("backup_bucket:"));
  assert.ok(workflow.includes("prochelia-preview-backups-eu-locked"));
  assert.ok(workflow.includes("belybuz-preview-d1-backups-eu"));
  assert.ok(workflow.includes("approved EU allowlist"));
  assert.ok(!workflow.includes("prochelia-preview-backups-eu-v2"));
});

test("Preview R2 restore is manually gated to the reviewed main branch", () => {
  assert.ok(workflow.includes("github.ref == 'refs/heads/main'"));
  assert.ok(workflow.includes("RESTORE_PREVIEW_R2_TO_ISOLATED_TEST_ONLY"));
});

test("Restore source is pinned to the EU Preview D1 and matching R2 object prefix", () => {
  assert.ok(workflow.includes("SOURCE_DB_NAME: prochelia-preview-eu-2026-11-17"));
  assert.ok(workflow.includes("PREVIEW_DB_ID: e3cf167c-37e1-4d72-9ac6-b3e27c14b97f"));
  assert.ok(workflow.includes("preview-d1/prochelia-preview-eu-2026-11-17"));
  assert.ok(workflow.includes("R2_BUCKET: ${{ inputs.backup_bucket }}"));
  assert.ok(!workflow.includes("prochelia-preview-db"));
  assert.ok(!workflow.includes("6adb95e5-e542-4bec-9008-fbea01042305"));
});

test("Both source and isolated restore D1 identities and EU jurisdictions are checked", () => {
  assert.ok(workflow.includes("source-d1.json"));
  assert.ok(workflow.includes("restore-d1.json"));
  assert.ok(workflow.includes('result.jurisdiction == "eu"'));
  assert.ok(workflow.includes("restore_db_name:"));
  assert.ok(workflow.includes("restore_db_id:"));
  assert.ok(workflow.includes("RESTORE_DB_NAME: ${{ inputs.restore_db_name }}"));
  assert.ok(workflow.includes("RESTORE_DB_ID: ${{ inputs.restore_db_id }}"));
  assert.ok(workflow.includes("belybuz-restore-validation-[0-9]{8}"));
  assert.ok(workflow.includes("RESTORE_DB_ID") && workflow.includes("PRODUCTION_DB_ID"));
  assert.ok(workflow.includes("RESTORE_DB_ID") && workflow.includes("PREVIEW_DB_ID"));
  assert.ok(!workflow.includes("66aa9d49-355f-40a2-a667-da3e9e1a64d6"));
  assert.ok(workflow.includes("process.env.RESTORE_DB_NAME"));
  assert.ok(workflow.includes("process.env.RESTORE_DB_ID"));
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
  assert.ok(workflow.includes("tenant-rollout/[0-9]{8}T[0-9]{6}Z-[0-9]+"));
  assert.ok(workflow.includes("--arg bucket \"$R2_BUCKET\""));
});

test("Post-restore checks parse Wrangler JSON explicitly and fail closed", () => {
  assert.ok(workflow.includes("quick_check is not proven healthy"));
  assert.ok(workflow.includes("foreign_key_check is not proven clean"));
  assert.ok(workflow.includes("len(valid) != 1"));
  assert.ok(!workflow.includes("select(has("));
});


test("Restore preflight checks tables, views, triggers and indexes", () => {
  const preflight = workflow.indexOf("Confirm isolated restore database is empty before any remote write");
  const restore = workflow.indexOf("Restore only into the isolated D1 database");
  assert.ok(preflight >= 0 && preflight < restore);
  assert.ok(workflow.includes("type IN ('table','view','trigger','index')"));
  assert.ok(workflow.includes("name NOT GLOB 'sqlite_*'"));
  assert.ok(workflow.includes("name NOT GLOB '_cf_*'"));
  assert.ok(workflow.includes("app_schema_object_count"));
  assert.ok(workflow.includes("scripts/verify_empty_restore_target.py"));
});

test("Restore preflight cannot silently fall back to a table-only count", () => {
  assert.ok(!workflow.includes("app_table_count"));
  assert.ok(guardScript.includes("No remote write performed"));
});
