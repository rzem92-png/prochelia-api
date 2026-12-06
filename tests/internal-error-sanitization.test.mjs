import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

test("schema initialization failures do not expose database exception messages", () => {
  for (const code of ["CONSOLIDATED_SCHEMA_ERROR", "STRATEGIC_SCHEMA_ERROR", "OPERATIONAL_SCHEMA_ERROR"]) {
    const index = source.indexOf(`error:'${code}'`);
    assert.notEqual(index, -1, `${code} handler exists`);
    const response = source.slice(index, index + 180);
    assert.doesNotMatch(response, /message\s*:\s*(?:e\.message|String\(e\.message)/);
  }
});

test("global continuity and complement failures return generic public errors", () => {
  assert.match(source, /error:'NATIONAL_CONTINUITY_ERROR'\},500\)/);
  assert.match(source, /error:'MASTER_COMPLEMENT_ERROR',version:VERSION\},500\)/);
});
