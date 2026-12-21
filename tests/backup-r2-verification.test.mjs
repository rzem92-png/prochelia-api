import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("logical backup excludes D1 internal tables that reject user SELECTs", () => {
  assert.ok(source.includes("name NOT GLOB '_cf_*'"));
  assert.match(source, /async function backupTables\(env\)/);
});

test("R2 backup verifies each uploaded object by HEAD, GET, byte size and SHA-256", () => {
  const verifier = source.slice(source.indexOf("async function verifyBackupObject"), source.indexOf("async function runNationalBackup"));
  assert.match(verifier, /bucket\.head\(key\)/);
  assert.match(verifier, /bucket\.get\(key\)/);
  assert.match(verifier, /Number\(head\.size\)!==Number\(expectedBytes\)/);
  assert.match(verifier, /backupHash\(actual\)!==expectedChecksum/);
  assert.match(verifier, /R2_OBJECT_MISSING_AFTER_PUT/);
  assert.match(verifier, /R2_OBJECT_CHECKSUM_MISMATCH/);
});

test("backup metadata is recorded only after object verification and COMPLETED is gated by verification", () => {
  const backup = source.slice(source.indexOf("async function runNationalBackup"), source.indexOf("async function nationalScaleStatus"));
  assert.match(backup, /await verifyBackupObject\(env\.BACKUP_BUCKET,key,bytes,checksum\);/);
  assert.match(backup, /INSERT INTO backup_verifications/);
  assert.match(backup, /'VERIFIED'/);
  assert.match(backup, /'FAILED'/);
  const verified = backup.indexOf("'VERIFIED'");
  const completed = backup.indexOf("status='COMPLETED'");
  assert.ok(verified >= 0 && completed > verified, "COMPLETED must follow successful verification record");
  assert.match(backup, /status='FAILED'/);
});
