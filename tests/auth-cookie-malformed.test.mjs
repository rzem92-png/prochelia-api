import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("getCookie fails closed for malformed percent-encoding", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const match = source.match(/function getCookie\(request, name\) \{[\s\S]*?\n\}/);
  assert.ok(match, "getCookie implementation exists");
  assert.match(match[0], /try\s*\{[\s\S]*decodeURIComponent\(encodedValue\)[\s\S]*\}\s*catch\s*\{[\s\S]*return null;/);
  assert.doesNotMatch(match[0], /return decodeURIComponent\(part\.slice\(idx \+ 1\)\.trim\(\)\)/);
});
