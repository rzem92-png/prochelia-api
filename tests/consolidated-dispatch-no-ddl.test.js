import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("consolidated dispatcher never performs schema DDL before method and handler routing",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  const start=source.indexOf("async function handleConsolidated");
  const end=source.indexOf("\nasync function ",start+20);
  const body=source.slice(start,end);
  assert.equal(body.includes("ensureConsolidatedSchema"),false);
  assert.equal(body.includes("CREATE TABLE"),false);
  assert.equal(body.includes("env.DB.prepare"),false);
  assert.ok(body.includes("request.method==='GET'"));
  assert.ok(body.includes("request.method==='POST'"));
  assert.ok(body.includes("return consolidatedInfo(env)"));
});

test("public consolidated info is static and does not require DB access",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  const start=source.indexOf("async function consolidatedInfo");
  const end=source.indexOf("\nasync function ",start+20);
  const body=source.slice(start,end);
  assert.equal(body.includes("env.DB"),false);
  assert.equal(body.includes("ensureConsolidatedSchema"),false);
});
