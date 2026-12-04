import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

test("all mutating API request bodies are capped at one mebibyte", () => {
  assert.match(source, /const MAX_API_REQUEST_BODY_BYTES = 1024 \* 1024/);
  const start = source.indexOf("async function boundApiRequestBody(request) {");
  const end = source.indexOf("\n}\n", start);
  assert.notEqual(start, -1);
  assert.ok(end > start);
  const body = source.slice(start, end);
  assert.match(body, /content-length/);
  assert.match(body, /request\.body\.getReader\(\)/);
  assert.match(body, /total\+=part\.value\.byteLength/);
  assert.match(body, /await reader\.cancel\(\)/);
  assert.match(body, /REQUEST_BODY_TOO_LARGE/);
});

test("body-size enforcement runs before the persistent rate limiter", () => {
  const guard = source.indexOf("const boundedBody=await boundApiRequestBody(request)");
  const limiter = source.indexOf("const rate=await productionRateLimit(request,env)", guard);
  assert.notEqual(guard, -1);
  assert.ok(limiter > guard);
});

test("the size guard is restricted to mutating methods and preserves non-mutating requests", () => {
  const start = source.indexOf("async function boundApiRequestBody(request) {");
  const end = source.indexOf("\n}\n", start);
  const body = source.slice(start, end);
  assert.match(body, /!isMutatingMethod\(request\.method\) \|\| !request\.body/);
  assert.match(body, /new Request\(request,\{body:bytes\}\)/);
});
