import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
const start = source.indexOf("async function getPrestations(env)");
const end = source.indexOf("\n}", start) + 2;
assert.notEqual(start, -1);
assert.ok(end > start);

const handler = source.slice(start, end);

test("public catalogue returns only active, explicitly selected public fields", () => {
  assert.match(handler, /SELECT id, name, description FROM prestations WHERE active = 1/);
  assert.doesNotMatch(handler, /SELECT \*|created_at|updated_at|tarifs|commission/);
});

test("public catalogue fails closed when D1 is unavailable or query fails", () => {
  assert.match(handler, /if \(!env\.DB\) return json\(\{ ok: false, error: 'SERVICE_UNAVAILABLE' \}, 503\)/);
  assert.match(handler, /catch \{\s*return json\(\{ ok: false, error: 'SERVICE_UNAVAILABLE' \}, 503\)/);
});

test("public catalogue does not disclose database connectivity internals", () => {
  assert.doesNotMatch(handler, /source: 'D1'|database: false|D1 non connectée/);
});
