import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { securitySchemaReady, REQUIRED_SECURITY_TABLES } from "../src/security-schema-readiness.js";

function mockDb(tables,fail=false){
  const statements=[];
  return {statements,prepare(sql){statements.push(sql);return {bind(name){return {async first(){if(fail)throw new Error("unavailable");return tables.has(name)?{name}:null;}};}};}};
}

test("security identity runtime DDL initializer is removed and readiness is used",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  assert.equal(source.includes("ensureSecuritySchema"),false);
  assert.ok((source.match(/securitySchemaReady\(env.DB\)/g)||[]).length>=7);
});

test("security readiness is read-only and requires migration 0016 tables",async()=>{
  const db=mockDb(new Set(REQUIRED_SECURITY_TABLES));
  assert.equal(await securitySchemaReady(db),true);
  assert.equal(db.statements.length,REQUIRED_SECURITY_TABLES.length);
  assert.ok(db.statements.every(sql=>/^SELECT\s+name\s+FROM\s+sqlite_master/i.test(sql)));
  assert.equal(db.statements.some(sql=>/CREATE|ALTER|INSERT|DELETE|UPDATE/i.test(sql)),false);
});

test("readiness fails closed for each missing table, absent DB and query errors",async()=>{
  for(const missing of REQUIRED_SECURITY_TABLES){
    const present=new Set(REQUIRED_SECURITY_TABLES.filter(x=>x!==missing));
    assert.equal(await securitySchemaReady(mockDb(present)),false,`missing table: ${missing}`);
  }
  assert.equal(await securitySchemaReady(null),false);
  assert.equal(await securitySchemaReady(mockDb(new Set(REQUIRED_SECURITY_TABLES),true)),false);
});
