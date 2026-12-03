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
  const scaleEnd=source.indexOf("\\nasync function backupStatus",scaleStart);
  const scaleBody=source.slice(scaleStart,scaleEnd);
  assert.ok(scaleBody.includes("encryptedAtRestByApplication:false"));
  assert.equal(scaleBody.includes("encryptedAtRestByApplication:true"),false);
});
