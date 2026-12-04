import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { publicBrandSchemaReady, REQUIRED_PUBLIC_BRAND_TABLES } from "../src/public-brand-schema-readiness.js";

function mockDb(tables, fail = false) {
  const statements=[];
  return {
    statements,
    prepare(sql) {
      statements.push(sql);
      return {bind(name){return {async first(){if(fail)throw new Error("unavailable");return tables.has(name)?{name}:null;}};}};
    },
  };
}

test("public interface config is static and public brand endpoint does not execute schema DDL",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  const interfaceStart=source.indexOf("async function interfaceConfigEndpoint");
  const interfaceEnd=source.indexOf("\nasync function ",interfaceStart+10);
  const interfaceBody=source.slice(interfaceStart,interfaceEnd);
  assert.equal(interfaceBody.includes("ensureProcheliaMasterComplementSchema"),false);
  assert.equal(interfaceBody.includes("env.DB.prepare"),false);
  const brandStart=source.indexOf("async function brandIdentityEndpoint");
  const brandEnd=source.indexOf("\nasync function ",brandStart+10);
  const brandBody=source.slice(brandStart,brandEnd);
  assert.equal(brandBody.includes("ensureProcheliaMasterComplementSchema"),false);
  assert.ok(brandBody.includes("publicBrandSchemaReady(env.DB)"));
});

test("brand schema readiness is read-only and requires migration-backed tables",async()=>{
  const db=mockDb(new Set(REQUIRED_PUBLIC_BRAND_TABLES));
  assert.equal(await publicBrandSchemaReady(db),true);
  assert.equal(db.statements.length,REQUIRED_PUBLIC_BRAND_TABLES.length);
  assert.ok(db.statements.every(sql=>/^SELECT\s+name\s+FROM\s+sqlite_master/i.test(sql)));
  assert.equal(db.statements.some(sql=>/CREATE|ALTER|INSERT|DELETE|UPDATE/i.test(sql)),false);
});

test("brand schema readiness fails closed for each missing table and DB errors",async()=>{
  for(const missing of REQUIRED_PUBLIC_BRAND_TABLES){
    const present=new Set(REQUIRED_PUBLIC_BRAND_TABLES.filter(x=>x!==missing));
    assert.equal(await publicBrandSchemaReady(mockDb(present)),false, `missing: ${missing}`);
  }
  assert.equal(await publicBrandSchemaReady(null),false);
  assert.equal(await publicBrandSchemaReady(mockDb(new Set(REQUIRED_PUBLIC_BRAND_TABLES),true)),false);
});
