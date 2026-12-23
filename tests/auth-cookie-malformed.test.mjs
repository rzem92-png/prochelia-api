import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import worker from "../src/index.js";

test("malformed session cookie is treated as unauthenticated, not an internal error", async () => {
  const request = new Request("https://api.example.test/api/auth/me", {
    headers: { cookie: "prochelia_session=%E0%A4%A" }
  });
  const response = await worker.fetch(request, { DB: {} });
  const body = await response.json();

  assert.equal(response.status, 401);
  assert.equal(body.authenticated, false);
  assert.equal(body.error, "UNAUTHENTICATED");
});

test("getCookie fails closed for malformed percent-encoding", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const match = source.match(/function getCookie\(request, name\) \{[\s\S]*?\n\}/);
  assert.ok(match, "getCookie implementation exists");
  assert.match(match[0], /try\s*\{[\s\S]*decodeURIComponent\(encodedValue\)[\s\S]*\}\s*catch\s*\{[\s\S]*return null;/);
  assert.doesNotMatch(match[0], /return decodeURIComponent\(part\.slice\(idx \+ 1\)\.trim\(\)\)/);
});
