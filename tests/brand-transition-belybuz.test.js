import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("API exposes BELYBUZ as the product brand", () => {
  assert.match(source, /service: 'BELYBUZ API'/);
  assert.match(source, /name:'BELYBUZ'/);
  assert.match(source, /legal_name:'BELYBUZ'/);
  assert.match(source, /identity:r\?\{\.\.\.r,name:PROCHELIA_BRAND\.name\}:null/);\n  assert.match(source, /filename="belybuz-finance-\$\{id\}\.html"/);\n  assert.match(source, /filename="belybuz-finance-\$\{id\}\.csv"/);\n  assert.doesNotMatch(source, /filename="prochelia-finance/);
});

test("legacy brand key remains for database compatibility", () => {
  assert.match(source, /brand_key='PROCHELIA'/);
  assert.match(source, /\.bind\(crypto\.randomUUID\(\),'PROCHELIA',PROCHELIA_BRAND\.name/);
});
