import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { strategicSchemaReady, REQUIRED_STRATEGIC_TABLES } from "../src/strategic-schema-readiness.js";

function mockDb(tables,fail=false){
  const statements=[];
  return {statements,prepare(sql){statements.push(sql);return {bind(name){return {async first(){if(fail)throw new Error("unavailable");return tables.has(name)?{name}:null;}};}};}};
}

test("strategic request-time DDL initializer and dispatcher preflight are removed",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  assert.equal(source.includes("ensureStrategicSchema"),false);
  assert.ok((source.match(/strategicSchemaReady\(env.DB\)/g)||[]).length>=7);
  const start=source.indexOf("async function handleStrategic");
  const end=source.indexOf("\nasync function ",start+20);
  const body=source.slice(start,end);
  assert.equal(body.includes("CREATE TABLE"),false);
  assert.equal(body.includes("env.DB.prepare"),false);
});

test("strategic readiness is read-only and requires migration 0010 tables",async()=>{
  const db=mockDb(new Set(REQUIRED_STRATEGIC_TABLES));
  assert.equal(await strategicSchemaReady(db),true);
  assert.equal(db.statements.length,REQUIRED_STRATEGIC_TABLES.length);
  assert.ok(db.statements.every(sql=>/^SELECT\s+name\s+FROM\s+sqlite_master/i.test(sql)));
  assert.equal(db.statements.some(sql=>/CREATE|ALTER|INSERT|DELETE|UPDATE/i.test(sql)),false);
});

test("strategic readiness fails closed for each missing table, absent DB and query errors",async()=>{
  for(const missing of REQUIRED_STRATEGIC_TABLES){
    const present=new Set(REQUIRED_STRATEGIC_TABLES.filter(x=>x!==missing));
    assert.equal(await strategicSchemaReady(mockDb(present)),false,`missing: ${missing}`);
  }
  assert.equal(await strategicSchemaReady(null),false);
  assert.equal(await strategicSchemaReady(mockDb(new Set(REQUIRED_STRATEGIC_TABLES),true)),false);
});
