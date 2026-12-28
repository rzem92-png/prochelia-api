import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/restore-preview-r2-backup-isolated-test.yml", import.meta.url), "utf8");

test("Restore dispatch names the locked EU Preview bucket, not the retired v2 bucket", () => {
  assert.ok(workflow.includes("bucket Preview EU verrouillé"));
  assert.ok(!workflow.includes("bucket Preview EU v2"));
});

test("Preview R2 restore is manually gated to main or the exact reviewed restore candidate branch", () => {
  assert.ok(workflow.includes("github.ref == 'refs/heads/main'"));
  assert.ok(workflow.includes("github.ref == 'refs/heads/belybuz/restore-sql-guard-clean-stack-v2-20261226'"));
  assert.ok(workflow.includes("RESTORE_PREVIEW_R2_TO_ISOLATED_TEST_ONLY"));
  assert.ok(workflow.includes("refs/heads/belybuz/restore-sql-guard-clean-stack-v2-20261226"));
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
  assert.ok(workflow.includes("RESTORE_DB_NAME: belybuz-restore-validation-20261213"));
  assert.ok(workflow.includes("RESTORE_DB_ID: 66aa9d49-355f-40a2-a667-da3e9e1a64d6"));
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

test("Remote restore uses a dependency-ordered D1-compatible SQL artifact", () => {
  assert.ok(workflow.includes("scripts/prepare-d1-restore.py"));
  assert.ok(workflow.includes("Prepare D1-compatible parent-first restore"));
  assert.ok(workflow.includes("prepared-check.sqlite"));
  assert.ok(workflow.includes("PRAGMA foreign_keys=ON"));
  assert.ok(workflow.includes('--file="$RUNNER_TEMP/prochelia-restore/prepared.sql"'));
  assert.ok(!workflow.includes('--file="$RUNNER_TEMP/prochelia-restore/backup.sql"'));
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

test("Local SQLite restore checks stop immediately on the first SQL error", () => {
  assert.ok(workflow.includes('sqlite3 -bail "$RUNNER_TEMP/prochelia-restore/local-check.sqlite"'));
  assert.ok(workflow.includes('| sqlite3 -bail "$RUNNER_TEMP/prochelia-restore/prepared-check.sqlite"'));
});

test("Restore runner exposes no credentials before preflight and scopes secrets to required steps", () => {
  const job = workflow.split("  restore-isolated:")[1].split("    steps:")[0];
  assert.ok(!job.includes("${{ secrets."));
  assert.ok(workflow.includes('test "$CONFIRM_RESTORE" = "RESTORE_PREVIEW_R2_TO_ISOLATED_TEST_ONLY"'));
  assert.ok(workflow.includes("CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}"));
  assert.ok(workflow.includes("AWS_ACCESS_KEY_ID: ${{ secrets.R2_EU_ACCESS_KEY_ID }}"));
  assert.ok(workflow.includes("BACKUP_ENCRYPTION_KEY: ${{ secrets.BACKUP_ENCRYPTION_KEY }}"));
});

test("Restore pins exact Wrangler and AWS CLI package versions instead of floating latest", () => {
  assert.ok(workflow.includes("wrangler@4.177.0"));
  assert.ok(workflow.includes("'awscli==1.46.3'"));
  assert.ok(!workflow.includes("wrangler@4 "));
  assert.ok(!workflow.includes("pip install --user --break-system-packages awscli"));
});
