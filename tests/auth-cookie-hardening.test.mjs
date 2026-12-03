import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
const start = source.indexOf("function getCookie(request, name) {");
const end = source.indexOf("\n}\n", start);
assert.notEqual(start, -1, "getCookie must exist");
assert.notEqual(end, -1, "getCookie must be a complete function");
const implementation = source.slice(start, end + 3);

test("malformed percent-encoding in the session cookie fails closed", () => {
  assert.match(implementation, /try\s*\{\s*return decodeURIComponent\(/);
  assert.match(implementation, /catch\s*\{\s*return null;\s*\}/);
  assert.match(implementation, /key !== name/);
});
