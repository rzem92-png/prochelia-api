import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/restore-preview-r2-backup-isolated-test.yml", import.meta.url), "utf8");

test("Restore dispatch names the canonical BELYBUZ EU Preview bucket", () => {
  assert.match(workflow, /bucket BELYBUZ Preview EU dédié/);
  assert.doesNotMatch(workflow, /bucket Preview EU v2/);
});

test("Preview R2 restore is manually gated to the reviewed main branch", () => {
  assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
  assert.match(workflow, /RESTORE_PREVIEW_R2_TO_ISOLATED_TEST_ONLY/);
});

test("Restore source is pinned to the new EU Preview D1 and matching R2 object prefix", () => {
  assert.match(workflow, /SOURCE_DB_NAME: prochelia-preview-eu-2026-11-17/);
  assert.match(workflow, /PREVIEW_DB_ID: e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
  assert.match(workflow, /preview-d1\/prochelia-preview-eu-2026-11-17/);
  assert.match(workflow, /R2_BUCKET: belybuz-preview-backups-eu/);
  assert.match(workflow, /result\.name == \"belybuz-preview-backups-eu\" and \.result\.jurisdiction == \"eu\"/);
  assert.doesNotMatch(workflow, /prochelia-preview-db|6adb95e5-e542-4bec-9008-fbea01042305/);
});

test("Both source and isolated restore D1 identities and EU jurisdictions are checked", () => {
  assert.match(workflow, /source-d1\.json/);
  assert.match(workflow, /restore-d1\.json/);
  assert.match(workflow, /result\.jurisdiction == "eu"/);
  assert.match(workflow, /RESTORE_DB_NAME: \$\{\{ inputs\.restore_db_name \}\}/);
  assert.match(workflow, /RESTORE_DB_ID: \$\{\{ inputs\.restore_db_id \}\}/);
  assert.match(workflow, /RESTORE_DB_ID.*!=.*PRODUCTION_DB_ID/);
  assert.match(workflow, /RESTORE_DB_ID.*!=.*PREVIEW_DB_ID/);
});

test("Restore validates encryption, checksum and SQLite integrity before remote writes", () => {
  assert.match(workflow, /gpg --batch/);
  assert.match(workflow, /sha256sum/);
  assert.match(workflow, /PRAGMA integrity_check/);
  assert.match(workflow, /PRAGMA foreign_key_check/);
  assert.ok(workflow.indexOf("Decrypt, verify checksum and test local SQLite restoration") < workflow.indexOf("Restore only into the isolated D1 database"));
});

test("Isolated restore target must be empty and is checked after restoration", () => {
  assert.match(workflow, /Confirm isolated restore database is empty before any remote write/);
  assert.match(workflow, /pre-restore\.json/);
  assert.match(workflow, /PRAGMA quick_check/);
  assert.match(workflow, /migration_count/);
});

test("Restore workflow pins third-party actions and restricts the generated object key format", () => {
  assert.match(workflow, /actions\/checkout@[0-9a-f]{40}/);
  assert.match(workflow, /actions\/setup-node@[0-9a-f]{40}/);
  assert.match(workflow, /\[0-9\]\{4\}\/\[0-9\]\{2\}\/\[0-9\]\{2\}/);
});


test("Restore requires a newly provisioned, named isolated EU D1 target instead of a stale hard-coded database", () => {
  assert.match(workflow, /restore_db_name:/);
  assert.match(workflow, /restore_db_id:/);
  assert.match(workflow, /belybuz-restore-validation-\[0-9\]\{8\}/);
  assert.match(workflow, /RESTORE_DB_ID.*!=.*PREVIEW_DB_ID/);
  assert.match(workflow, /RESTORE_DB_ID.*!=.*PRODUCTION_DB_ID/);
  assert.match(workflow, /process\.env\.RESTORE_DB_NAME/);
  assert.match(workflow, /process\.env\.RESTORE_DB_ID/);
  assert.doesNotMatch(workflow, /6b9a2659-53b7-499a-a53c-eeae64166508/);
});


test("Restore workflow reports the supplied target and never retains the retired restore UUID", () => {
  assert.match(workflow, /SQL restored only to the explicitly selected isolated EU D1 target: \$RESTORE_DB_NAME/);
  assert.doesNotMatch(workflow, /6b9a2659-53b7-499a-a53c-eeae64166508/);
});


test("Restore re-verifies private R2 access before downloading the backup", () => {
  const first = workflow.indexOf("Verify R2 bucket remains private before downloading backup");
  const second = workflow.indexOf("Download encrypted backup and checksum from R2 EU");
  assert.ok(first >= 0 && second > first);
  assert.ok(workflow.includes("domains/managed"));
  assert.ok(workflow.includes("domains/custom"));
  assert.ok(workflow.includes(".result.enabled == false"));
  assert.ok(workflow.includes(".result.domains // []"));
});


const canonicalRestore = await readFile(new URL("../.github/workflows/restore-preview-d1-test.yml", import.meta.url), "utf8");

test("Canonical BELYBUZ restore downloads the backup from private R2, not GitHub artifacts", () => {
  assert.match(canonicalRestore, /R2_BUCKET: belybuz-preview-backups-eu/);
  assert.match(canonicalRestore, /aws s3api list-objects-v2/);
  assert.match(canonicalRestore, /aws s3 cp "s3:\/\/\$R2_BUCKET\/\$key"/);
  assert.doesNotMatch(canonicalRestore, /gh run download/);
});

test("Canonical restore pins the exact successful main-branch backup workflow run", () => {
  assert.match(canonicalRestore, /gh run view "\$BACKUP_RUN_ID"/);
  assert.match(canonicalRestore, /\.status == "completed" and \.conclusion == "success"/);
  assert.match(canonicalRestore, /\.event == "workflow_dispatch" and \.headBranch == "main"/);
  assert.match(canonicalRestore, /EXPECTED_BACKUP_WORKFLOW/);
});

test("Canonical restore requires a unique encrypted R2 object and its SHA-256 manifest", () => {
  assert.match(canonicalRestore, /Expected exactly one encrypted backup object/);
  assert.match(canonicalRestore, /Matching SHA-256 manifest is missing/);
  assert.match(canonicalRestore, /sha256sum/);
  assert.match(canonicalRestore, /actual.*expected/);
});

test("Canonical restore writes only to the dedicated isolated BELYBUZ validation D1", () => {
  assert.match(canonicalRestore, /RESTORE_DB_NAME: belybuz-restore-validation-20261210/);
  assert.match(canonicalRestore, /RESTORE_DB_ID: \$\{\{ inputs\.restore_test_db_id \}\}/);
  assert.match(canonicalRestore, /8b92d492-462d-4b45-be17-e982fc605eca/);
  assert.match(canonicalRestore, /RESTORE_DB_ID.*!=.*e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
});

test("Canonical restore verifies schema version and SQLite integrity after import", () => {
  assert.match(canonicalRestore, /PRAGMA integrity_check/);
  assert.match(canonicalRestore, /PRAGMA foreign_key_check/);
  assert.match(canonicalRestore, /0023_organization_membership_foundation\.sql/);
});
