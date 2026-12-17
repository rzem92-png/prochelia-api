import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/restore-preview-r2-backup-isolated-test.yml", import.meta.url), "utf8");

test("Restore dispatch names the locked EU Preview bucket, not the retired v2 bucket", () => {
  assert.ok(workflow.includes("bucket Preview EU verrouillé"));
  assert.ok(!workflow.includes("bucket Preview EU v2"));
});

test("Preview R2 restore is manually gated to the reviewed main branch", () => {
  assert.ok(workflow.includes("github.ref == 'refs/heads/main'"));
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
  assert.ok(workflow.includes("restore_db_name:"));
  assert.ok(workflow.includes("restore_db_id:"));
  assert.ok(workflow.includes("RESTORE_DB_NAME: ${{ inputs.restore_db_name }}"));
  assert.ok(workflow.includes("RESTORE_DB_ID: ${{ inputs.restore_db_id }}"));
  assert.ok(workflow.includes("belybuz-restore-validation-"));
  assert.ok(!workflow.includes("belybuz-restore-validation-20261213"));
  assert.ok(!workflow.includes("66aa9d49-355f-40a2-a667-da3e9e1a64d6"));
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

test("Restore target is dispatch-supplied, EU-verified and protected by a strict empty-target check", () => {
  assert.ok(workflow.includes("RESTORE_DB_NAME: ${{ inputs.restore_db_name }}"));
  assert.ok(workflow.includes("RESTORE_DB_ID: ${{ inputs.restore_db_id }}"));
  assert.ok(workflow.includes("^belybuz-restore-validation-[a-z0-9-]{1,40}$"));
  assert.match(workflow, /RESTORE_DB_ID.*PREVIEW_DB_ID/);
  assert.match(workflow, /RESTORE_DB_ID.*PRODUCTION_DB_ID/);
  assert.ok(workflow.includes("Target is initialized. Use a newly provisioned, separately pinned empty validation D1"));
  assert.ok(workflow.includes('result.jurisdiction == "eu"'));
});


test("Generated Wrangler config accepts only a canonical UUID, not arbitrary hyphen placement", () => {
  assert.ok(workflow.includes("!/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(id || \"\")"));
  assert.ok(!workflow.includes("!/^[0-9a-fA-F-]{36}$/.test(id || \"\")"));
});


test("Restore target identity and empty-state checks must complete before the first remote restore write", () => {
  const identity = workflow.indexOf("Verify exact isolated D1 restore target and generate Wrangler config");
  const empty = workflow.indexOf("Confirm isolated restore database is empty before any remote write");
  const restore = workflow.indexOf("Restore only into the isolated D1 database");
  assert.ok(identity >= 0 && empty > identity && restore > empty);
  const identityBlock = workflow.slice(identity, empty);
  assert.ok(identityBlock.includes("result.uuid == $id"));
  assert.ok(identityBlock.includes("result.name == $name"));
  assert.ok(identityBlock.includes('result.jurisdiction == "eu"'));
  const emptyBlock = workflow.slice(empty, restore);
  assert.ok(emptyBlock.includes("app_table_count"));
  assert.ok(emptyBlock.includes("No remote write performed"));
});

test("Restore target Wrangler binding is derived from the verified dispatch inputs, never a pinned populated database", () => {
  const identity = workflow.indexOf("Verify exact isolated D1 restore target and generate Wrangler config");
  const download = workflow.indexOf("Download encrypted backup and checksum from R2 EU");
  const block = workflow.slice(identity, download);
  assert.ok(block.includes("database_name: name"));
  assert.ok(block.includes("database_id: id"));
  assert.ok(block.includes("const name = process.env.RESTORE_DB_NAME"));
  assert.ok(block.includes("const id = process.env.RESTORE_DB_ID"));
  assert.ok(!block.includes('database_name: "belybuz-restore-validation-20261213"'));
  assert.ok(!block.includes('database_id: "66aa9d49-355f-40a2-a667-da3e9e1a64d6"'));
});


test("Encrypted backup checksum and local SQLite checks precede every remote D1 command", () => {
  const decrypt = workflow.indexOf("Decrypt, verify checksum and test local SQLite restoration");
  const remoteRead = workflow.indexOf("wrangler@4 d1 execute", workflow.indexOf("Verify exact isolated D1 restore target"));
  const emptyPreflight = workflow.indexOf("Confirm isolated restore database is empty before any remote write");
  const remoteWrite = workflow.indexOf("wrangler@4 d1 execute", workflow.indexOf("Restore only into the isolated D1 database"));
  assert.ok(decrypt >= 0 && remoteRead > decrypt);
  assert.ok(emptyPreflight > decrypt);
  assert.ok(remoteWrite > emptyPreflight);
  const localChecks = workflow.slice(decrypt, remoteRead);
  assert.ok(localChecks.includes("sha256sum"));
  assert.ok(localChecks.includes("PRAGMA integrity_check"));
  assert.ok(localChecks.includes("PRAGMA foreign_key_check"));
  assert.ok(!localChecks.includes("--remote"));
});