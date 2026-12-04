import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { finalHardeningSchemaReady, REQUIRED_FINAL_HARDENING_TABLES } from "../src/final-hardening-schema-readiness.js";

function mockDb(tables,fail=false){
  const statements=[];
  return {statements,prepare(sql){statements.push(sql);return {bind(name){return {async first(){if(fail)throw new Error("unavailable");return tables.has(name)?{name}:null;}};}};}};
}

test("final hardening request-time DDL initializer is removed and readiness is used",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  assert.equal(source.includes("ensureFinalHardeningSchema"),false);
  assert.ok((source.match(/finalHardeningSchemaReady\(env.DB\)/g)||[]).length>=4);
});

test("final hardening readiness checks migration tables using read-only queries",async()=>{
  const db=mockDb(new Set(REQUIRED_FINAL_HARDENING_TABLES));
  assert.equal(await finalHardeningSchemaReady(db),true);
  assert.equal(db.statements.length,REQUIRED_FINAL_HARDENING_TABLES.length);
  assert.ok(db.statements.every(sql=>/^SELECT\s+name\s+FROM\s+sqlite_master/i.test(sql)));
  assert.equal(db.statements.some(sql=>/CREATE|ALTER|INSERT|DELETE|UPDATE/i.test(sql)),false);
});

test("final hardening readiness fails closed for each missing table, absent DB and query errors",async()=>{
  for(const missing of REQUIRED_FINAL_HARDENING_TABLES){
    const present=new Set(REQUIRED_FINAL_HARDENING_TABLES.filter(x=>x!==missing));
    assert.equal(await finalHardeningSchemaReady(mockDb(present)),false,`missing: ${missing}`);
  }
  assert.equal(await finalHardeningSchemaReady(null),false);
  assert.equal(await finalHardeningSchemaReady(mockDb(new Set(REQUIRED_FINAL_HARDENING_TABLES),true)),false);
});
