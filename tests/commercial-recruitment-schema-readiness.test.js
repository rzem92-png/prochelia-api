import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { commercialRecruitmentSchemaReady, REQUIRED_COMMERCIAL_RECRUITMENT_TABLES } from "../src/commercial-recruitment-schema-readiness.js";

function mockDb(tables,fail=false){
  const statements=[];
  return {statements,prepare(sql){statements.push(sql);return {bind(name){return {async first(){if(fail)throw new Error("db unavailable");return tables.has(name)?{name}:null;}};}};}};
}

test("commercial/recruitment runtime DDL is removed and routes use migration readiness",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  assert.equal(source.includes("ensureCommercialRecruitmentSchema"),false);
  assert.ok((source.match(/commercialRecruitmentSchemaReady\(env.DB\)/g)||[]).length>=6);
});

test("readiness checks all migration-backed tables using read-only SQL only",async()=>{
  const db=mockDb(new Set(REQUIRED_COMMERCIAL_RECRUITMENT_TABLES));
  assert.equal(await commercialRecruitmentSchemaReady(db),true);
  assert.equal(db.statements.length,REQUIRED_COMMERCIAL_RECRUITMENT_TABLES.length);
  assert.ok(db.statements.every(sql=>/^SELECT\s+name\s+FROM\s+sqlite_master/i.test(sql)));
  assert.equal(db.statements.some(sql=>/CREATE|ALTER|INSERT|DELETE|UPDATE/i.test(sql)),false);
});

test("readiness fails closed for every missing table and DB/query failure",async()=>{
  for(const missing of REQUIRED_COMMERCIAL_RECRUITMENT_TABLES){
    const present=new Set(REQUIRED_COMMERCIAL_RECRUITMENT_TABLES.filter(x=>x!==missing));
    assert.equal(await commercialRecruitmentSchemaReady(mockDb(present)),false, `missing: ${missing}`);
  }
  assert.equal(await commercialRecruitmentSchemaReady(null),false);
  assert.equal(await commercialRecruitmentSchemaReady(mockDb(new Set(REQUIRED_COMMERCIAL_RECRUITMENT_TABLES),true)),false);
});
