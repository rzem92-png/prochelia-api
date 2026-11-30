import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { operationalSchemaReady, REQUIRED_OPERATIONAL_TABLES, REQUIRED_ACTION_OUTBOX_COLUMNS } from "../src/operational-schema-readiness.js";

function mockDb(tables,columns=REQUIRED_ACTION_OUTBOX_COLUMNS,fail=false){
  const statements=[];
  return {statements,prepare(sql){statements.push(sql);return {bind(name){return {async first(){if(fail)throw new Error("unavailable");return tables.has(name)?{name}:null;},async all(){if(fail)throw new Error("unavailable");return {success:true,results:columns.map(name=>({name}))};}};},async all(){if(fail)throw new Error("unavailable");return {success:true,results:columns.map(name=>({name}))};}};}};
}

test("operational request-time DDL initializer and dispatcher preflight are removed",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  assert.equal(source.includes("ensureOperationalSchema"),false);
  assert.ok((source.match(/operationalSchemaReady\(env.DB\)/g)||[]).length>=9);
  const start=source.indexOf("async function handleV139");
  const end=source.indexOf("\nasync function ",start+20);
  const body=source.slice(start,end);
  assert.equal(body.includes("CREATE TABLE"),false);
  assert.equal(body.includes("operationalSchemaReady"),false);
});

test("operational readiness is read-only and requires migration 0014 tables/columns",async()=>{
  const db=mockDb(new Set(REQUIRED_OPERATIONAL_TABLES));
  assert.equal(await operationalSchemaReady(db),true);
  assert.ok(db.statements.every(sql=>/^SELECT\s+name\s+FROM\s+sqlite_master|^PRAGMA\s+table_info/i.test(sql)));
  assert.equal(db.statements.some(sql=>/CREATE|ALTER|INSERT|DELETE|UPDATE/i.test(sql)),false);
  assert.ok(REQUIRED_ACTION_OUTBOX_COLUMNS.every(column=>column));
});

test("operational readiness fails closed for missing tables, columns, DB and query errors",async()=>{
  for(const missing of REQUIRED_OPERATIONAL_TABLES){
    const present=new Set(REQUIRED_OPERATIONAL_TABLES.filter(x=>x!==missing));
    assert.equal(await operationalSchemaReady(mockDb(present)),false,`missing table: ${missing}`);
  }
  for(const missing of REQUIRED_ACTION_OUTBOX_COLUMNS){
    assert.equal(await operationalSchemaReady(mockDb(new Set(REQUIRED_OPERATIONAL_TABLES),REQUIRED_ACTION_OUTBOX_COLUMNS.filter(x=>x!==missing))),false,`missing column: ${missing}`);
  }
  assert.equal(await operationalSchemaReady(null),false);
  assert.equal(await operationalSchemaReady(mockDb(new Set(REQUIRED_OPERATIONAL_TABLES),REQUIRED_ACTION_OUTBOX_COLUMNS,true)),false);
});
