import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/index.js";
import { nationalContinuitySchemaReady, REQUIRED_NATIONAL_CONTINUITY_TABLES } from "../src/national-continuity-schema-readiness.js";

function mockDb(tables,fail=false){
  const statements=[];
  return {statements,prepare(sql){statements.push(sql);return {bind(name){return {async first(){if(fail)throw new Error("unavailable");return tables.has(name)?{name}:null;}};}};}};
}

test("national continuity runtime DDL is removed and manager routes authenticate before schema reads",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  assert.equal(source.includes("ensureNationalContinuitySchema"),false);
  assert.ok((source.match(/nationalContinuitySchemaReady\(env.DB\)/g)||[]).length>=2);
  const wrapperStart=source.indexOf("const __procheliaNationalHandle");
  const wrapperEnd=source.indexOf("\n/* ===",wrapperStart+30);
  const wrapper=source.slice(wrapperStart,wrapperEnd);
  for(const path of ["/api/system/scale","/api/system/backups","/api/system/backup/run"]){
    const routeStart=wrapper.indexOf(path);
    assert.ok(routeStart>=0);
    const authPos=wrapper.indexOf("getSessionUser",routeStart);
    const readinessPos=wrapper.indexOf("nationalContinuitySchemaReady",routeStart);
    assert.ok(authPos>=0 && (readinessPos<0 || authPos<readinessPos),`auth before readiness for ${path}`);
  }
});

test("national continuity readiness is read-only and requires all migration tables",async()=>{
  const db=mockDb(new Set(REQUIRED_NATIONAL_CONTINUITY_TABLES));
  assert.equal(await nationalContinuitySchemaReady(db),true);
  assert.equal(db.statements.length,REQUIRED_NATIONAL_CONTINUITY_TABLES.length);
  assert.ok(db.statements.every(sql=>/^SELECT\s+name\s+FROM\s+sqlite_master/i.test(sql)));
  assert.equal(db.statements.some(sql=>/CREATE|ALTER|INSERT|DELETE|UPDATE/i.test(sql)),false);
});

test("readiness fails closed for each missing table, absent DB and query failure",async()=>{
  for(const missing of REQUIRED_NATIONAL_CONTINUITY_TABLES){
    const present=new Set(REQUIRED_NATIONAL_CONTINUITY_TABLES.filter(x=>x!==missing));
    assert.equal(await nationalContinuitySchemaReady(mockDb(present)),false,`missing: ${missing}`);
  }
  assert.equal(await nationalContinuitySchemaReady(null),false);
  assert.equal(await nationalContinuitySchemaReady(mockDb(new Set(REQUIRED_NATIONAL_CONTINUITY_TABLES),true)),false);
});


test("automatic national backups are disabled unless explicitly authorized",async()=>{
  let scheduledCalls=0;
  await worker.scheduled({cron:"0 3 * * *"},{},{waitUntil(){scheduledCalls++;}});
  assert.equal(scheduledCalls,0,"default schedule must not write D1 or R2");
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  assert.ok(source.includes("BACKUP_AUTOMATION_ENABLED !== 'true'"));
  assert.ok(source.includes("BACKUP_AUTOMATION_DISABLED"));
});
