import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/restore-preview-r2-backup-isolated-test.yml", import.meta.url), "utf8");

test("Restore is manually gated to reviewed main and exact confirmation", () => {
  assert.ok(workflow.includes("github.ref == 'refs/heads/main'"));
  assert.ok(workflow.includes("RESTORE_PREVIEW_R2_TO_ISOLATED_TEST_ONLY"));
});

test("Restore source and R2 bucket are pinned to the exact EU Preview resources", () => {
  assert.ok(workflow.includes("SOURCE_DB_NAME: prochelia-preview-eu-2026-11-17"));
  assert.ok(workflow.includes("PREVIEW_DB_ID: e3cf167c-37e1-4d72-9ac6-b3e27c14b97f"));
  assert.ok(workflow.includes("preview-d1/prochelia-preview-eu-2026-11-17"));
  assert.ok(workflow.includes("R2_BUCKET: belybuz-preview-backups-eu"));
  assert.ok(workflow.includes('result.name == "belybuz-preview-backups-eu"'));
});

test("Restore requires a separately named isolated EU D1 target and rejects Preview and Production IDs", () => {
  assert.ok(workflow.includes("restore_db_name:"));
  assert.ok(workflow.includes("restore_db_id:"));
  assert.ok(workflow.includes("RESTORE_DB_ID") && workflow.includes("PRODUCTION_DB_ID"));
  assert.ok(workflow.includes("RESTORE_DB_ID") && workflow.includes("PREVIEW_DB_ID"));
  assert.ok(workflow.includes("process.env.RESTORE_DB_NAME"));
  assert.ok(workflow.includes("process.env.RESTORE_DB_ID"));
  assert.ok(workflow.includes("result.jurisdiction == \"eu\""));
});

test("Restore validates encryption, checksum and local SQLite integrity before remote writes", () => {
  assert.ok(workflow.includes("gpg --batch"));
  assert.ok(workflow.includes("sha256sum"));
  assert.ok(workflow.includes("PRAGMA integrity_check"));
  assert.ok(workflow.includes("PRAGMA foreign_key_check"));
  assert.ok(workflow.indexOf("Decrypt, verify checksum and test local SQLite restoration") < workflow.indexOf("Restore only into the isolated D1 database"));
});

test("Isolated restore target must be empty before writing and is checked after restoration", () => {
  assert.ok(workflow.includes("Confirm isolated restore database is empty before any remote write"));
  assert.ok(workflow.includes("pre-restore.json"));
  assert.ok(workflow.includes("($r | length) == 1"));
  assert.ok(workflow.includes("$r[0].success == true"));
  assert.ok(workflow.includes('($r[0].results | type) == "array"'));
  assert.ok(workflow.includes('($r[0].results | length) == 0'));
  assert.ok(workflow.includes("PRAGMA quick_check"));
  assert.ok(workflow.includes("migration_count"));
});

test("Restore pins third-party actions and restricts generated object key format", () => {
  assert.ok(workflow.includes("actions/checkout@11d5960a326750d5838078e36cf38b85af677262"));
  assert.ok(workflow.includes("actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020"));
  assert.ok(workflow.includes("[0-9]{4}/[0-9]{2}/[0-9]{2}"));
});

test("Restore re-verifies private R2 access before downloading the backup", () => {
  const first = workflow.indexOf("Verify R2 bucket remains private before downloading backup");
  const second = workflow.indexOf("Download encrypted backup and checksum from R2 EU");
  assert.ok(first >= 0 && second > first);
  assert.ok(workflow.includes("domains/managed"));
  assert.ok(workflow.includes("domains/custom"));
  assert.ok(workflow.includes(".result.enabled == false"));
});

const legacyRestore = await readFile(new URL("../.github/workflows/restore-preview-d1-test.yml", import.meta.url), "utf8");

test("Legacy fixed-target restore workflow is retired and cannot perform remote operations", () => {
  assert.ok(legacyRestore.includes("ancien workflow de restauration retiré"));
  assert.ok(legacyRestore.includes("workflow_dispatch"));
  assert.ok(legacyRestore.includes("exit 1"));
  assert.ok(!legacyRestore.includes("wrangler"));
  assert.ok(!legacyRestore.includes("aws s3"));
  assert.ok(!legacyRestore.includes("CLOUDFLARE_API_TOKEN"));
  assert.ok(!legacyRestore.includes("RESTORE_DB_ID"));
});
