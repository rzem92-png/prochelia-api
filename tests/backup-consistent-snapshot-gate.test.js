import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("logical backup execution is blocked until a consistent snapshot provider exists",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  const start=source.indexOf("async function runNationalBackup");
  const end=source.indexOf("\nasync function nationalScaleStatus",start);
  const body=source.slice(start,end);
  assert.ok(body.includes("BACKUP_SNAPSHOT_UNSUPPORTED"));
  assert.equal(body.includes("LIMIT ? OFFSET ?"),false);
  assert.equal(body.includes("BACKUP_BUCKET.put"),false);
  assert.equal(body.includes("INSERT INTO backup_runs"),false);
  assert.equal(body.includes("INSERT INTO backup_objects"),false);
});

test("backup status does not advertise automation or consistency while unsupported",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  const start=source.indexOf("async function backupStatus");
  const end=source.indexOf("\nconst __procheliaNationalHandle",start);
  const body=source.slice(start,end);
  assert.ok(body.includes("supported:false"));
  assert.ok(body.includes("enabled:false"));
  assert.ok(body.includes("automatic:false"));
  assert.ok(body.includes("consistency:'UNSUPPORTED'"));
  const scaleStart=source.indexOf("async function nationalScaleStatus");
  const scaleEnd=source.indexOf("\nasync function backupStatus",scaleStart);
  const scaleBody=source.slice(scaleStart,scaleEnd);
  assert.ok(scaleBody.includes("encryptedAtRestByApplication:false"));
  assert.equal(scaleBody.includes("encryptedAtRestByApplication:true"),false);
});

test("legacy scheduled Preview backup and remote restore paths are hard-stopped",()=>{
  const files=[
    "../.github/workflows/backup-preview-d1.yml",
    "../.github/workflows/restore-preview-d1-test-v2.yml",
    "../.github/workflows/restore-preview-d1-test.yml",
    "../.github/workflows/backup-production-d1-to-r2.yml",
    "../.github/workflows/restore-production-backup-isolated-test.yml"
  ];
  for (const relative of files) {
    const workflow=readFileSync(new URL(relative,import.meta.url),"utf8");
    assert.match(workflow,/HARD STOP/);
    assert.match(workflow,/exit 1/);
    assert.doesNotMatch(workflow,/secrets\./);
    assert.doesNotMatch(workflow,/wrangler@4 d1 (export|execute)/);
    assert.doesNotMatch(workflow,/gh run download/);
  }
  const legacyBackup=readFileSync(new URL(files[0],import.meta.url),"utf8");
  assert.doesNotMatch(legacyBackup,/schedule:/);
});
