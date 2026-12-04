import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { consolidatedSchemaReady, REQUIRED_CONSOLIDATED_TABLES, REQUIRED_PLATFORM_SETTINGS } from "../src/consolidated-schema-readiness.js";

function mockDb(tables,settings=REQUIRED_PLATFORM_SETTINGS,fail=false){
  const statements=[];
  return {statements,prepare(sql){statements.push(sql);return {bind(value){return {async first(){if(fail)throw new Error("unavailable");if(sql.includes("sqlite_master"))return tables.has(value)?{name:value}:null;return settings.includes(value)?{key:value}:null;}};}};}};
}

test("consolidated runtime DDL initializer is removed and readiness checks are used",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  assert.equal(source.includes("ensureConsolidatedSchema"),false);
  assert.ok((source.match(/consolidatedSchemaReady\(env.DB\)/g)||[]).length>=5);
});

test("consolidated readiness is read-only and requires migration 0018 tables and seed settings",async()=>{
  const db=mockDb(new Set(REQUIRED_CONSOLIDATED_TABLES));
  assert.equal(await consolidatedSchemaReady(db),true);
  assert.equal(db.statements.length,REQUIRED_CONSOLIDATED_TABLES.length+REQUIRED_PLATFORM_SETTINGS.length);
  assert.ok(db.statements.every(sql=>/^SELECT\s+name\s+FROM\s+sqlite_master|^SELECT\s+key\s+FROM\s+platform_settings/i.test(sql)));
  assert.equal(db.statements.some(sql=>/CREATE|ALTER|INSERT|DELETE|UPDATE/i.test(sql)),false);
});

test("consolidated readiness fails closed for every missing table/seed, DB and query failure",async()=>{
  for(const missing of REQUIRED_CONSOLIDATED_TABLES){
    const present=new Set(REQUIRED_CONSOLIDATED_TABLES.filter(x=>x!==missing));
    assert.equal(await consolidatedSchemaReady(mockDb(present)),false,`missing table: ${missing}`);
  }
  for(const missing of REQUIRED_PLATFORM_SETTINGS){
    assert.equal(await consolidatedSchemaReady(mockDb(new Set(REQUIRED_CONSOLIDATED_TABLES),REQUIRED_PLATFORM_SETTINGS.filter(x=>x!==missing))),false,`missing seed: ${missing}`);
  }
  assert.equal(await consolidatedSchemaReady(null),false);
  assert.equal(await consolidatedSchemaReady(mockDb(new Set(REQUIRED_CONSOLIDATED_TABLES),REQUIRED_PLATFORM_SETTINGS,true)),false);
});
