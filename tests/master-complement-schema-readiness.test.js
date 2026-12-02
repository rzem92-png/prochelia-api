import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { masterComplementSchemaReady, REQUIRED_MASTER_COMPLEMENT_TABLES } from "../src/master-complement-schema-readiness.js";

function mockDb(tables,fail=false){
  const statements=[];
  return {statements,prepare(sql){statements.push(sql);return {bind(name){return {async first(){if(fail)throw new Error("unavailable");return tables.has(name)?{name}:null;}};}};}};
}

test("master complement runtime DDL initializer is removed and manager routes use readiness",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  assert.equal(source.includes("ensureProcheliaMasterComplementSchema"),false);
  assert.ok((source.match(/masterComplementSchemaReady\(env.DB\)/g)||[]).length>=5);
});

test("master complement readiness is read-only and requires migration 0013 tables",async()=>{
  const db=mockDb(new Set(REQUIRED_MASTER_COMPLEMENT_TABLES));
  assert.equal(await masterComplementSchemaReady(db),true);
  assert.equal(db.statements.length,REQUIRED_MASTER_COMPLEMENT_TABLES.length);
  assert.ok(db.statements.every(sql=>/^SELECT\s+name\s+FROM\s+sqlite_master/i.test(sql)));
  assert.equal(db.statements.some(sql=>/CREATE|ALTER|INSERT|DELETE|UPDATE/i.test(sql)),false);
});

test("readiness fails closed for every missing table, absent DB and query errors",async()=>{
  for(const missing of REQUIRED_MASTER_COMPLEMENT_TABLES){
    const present=new Set(REQUIRED_MASTER_COMPLEMENT_TABLES.filter(x=>x!==missing));
    assert.equal(await masterComplementSchemaReady(mockDb(present)),false,`missing table: ${missing}`);
  }
  assert.equal(await masterComplementSchemaReady(null),false);
  assert.equal(await masterComplementSchemaReady(mockDb(new Set(REQUIRED_MASTER_COMPLEMENT_TABLES),true)),false);
});
