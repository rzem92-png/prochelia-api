import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("API exposes BELYBUZ as the product brand", () => {
  assert.ok(source.includes("service: 'BELYBUZ API'"));
  assert.ok(source.includes("name:'BELYBUZ'"));
  assert.ok(source.includes("legal_name:'BELYBUZ'"));
  assert.ok(source.includes("identity:r?{...r,name:PROCHELIA_BRAND.name}:null"));
  assert.ok(source.includes('filename="belybuz-finance-${id}.html"'));
  assert.ok(source.includes('filename="belybuz-finance-${id}.csv"'));
  assert.ok(!source.includes('filename="prochelia-finance'));
});

test("legacy brand key remains for database compatibility", () => {
  assert.ok(source.includes("brand_key='PROCHELIA'"));
  assert.ok(source.includes(".bind(crypto.randomUUID(),'PROCHELIA',PROCHELIA_BRAND.name"));
});
