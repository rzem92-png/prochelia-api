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
  assert.match(body, /new Request\(request\.url,\{/);
  assert.match(body, /headers\.delete\('content-length'\)/);
});


test("streaming request-body guard accepts exactly one mebibyte and reconstructs it", async () => {
  const { runInNewContext } = await import("node:vm");
  const start = source.indexOf("async function boundApiRequestBody(request) {");
  const end = source.indexOf("\n}\n", start);
  const implementation = source.slice(start, end + 3);
  const guard = runInNewContext(`(${implementation})`, {
    isMutatingMethod: method => ["POST", "PUT", "PATCH", "DELETE"].includes(method),
    json: (payload, status) => new Response(JSON.stringify(payload), { status }),
    VERSION: "test",
    MAX_API_REQUEST_BODY_BYTES: 1024 * 1024,
    Request,
    Headers
  });
  const bytes = new Uint8Array(1024 * 1024);
  const request = new Request("https://api.example.test/test", { method: "POST", body: bytes });
  const result = await guard(request);
  assert.equal(result.ok, true);
  assert.equal((await result.request.arrayBuffer()).byteLength, 1024 * 1024);
});

test("streaming request-body guard cancels a chunked body one byte over the cap", async () => {
  const { runInNewContext } = await import("node:vm");
  const start = source.indexOf("async function boundApiRequestBody(request) {");
  const end = source.indexOf("\n}\n", start);
  const implementation = source.slice(start, end + 3);
  const guard = runInNewContext(`(${implementation})`, {
    isMutatingMethod: method => ["POST", "PUT", "PATCH", "DELETE"].includes(method),
    json: (payload, status) => new Response(JSON.stringify(payload), { status }),
    VERSION: "test",
    MAX_API_REQUEST_BODY_BYTES: 1024 * 1024,
    Request,
    Headers
  });
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(1024 * 1024));
      controller.enqueue(new Uint8Array(1));
      controller.close();
    },
    cancel() { cancelled = true; }
  });
  const request = new Request("https://api.example.test/test", { method: "POST", body: stream, duplex: "half" });
  const result = await guard(request);
  assert.equal(result.ok, false);
  assert.equal(result.response.status, 413);
  assert.equal((await result.response.json()).error, "REQUEST_BODY_TOO_LARGE");
  assert.equal(cancelled, true);
});

test("declared oversized Content-Length is rejected before reading the body", async () => {
  const { runInNewContext } = await import("node:vm");
  const start = source.indexOf("async function boundApiRequestBody(request) {");
  const end = source.indexOf("\n}\n", start);
  const guard = runInNewContext(`(${source.slice(start, end + 3)})`, {
    isMutatingMethod: method => ["POST", "PUT", "PATCH", "DELETE"].includes(method),
    json: (payload, status) => new Response(JSON.stringify(payload), { status }),
    VERSION: "test",
    MAX_API_REQUEST_BODY_BYTES: 1024 * 1024,
    Request,
    Headers
  });
  const request = new Request("https://api.example.test/test", {
    method: "POST",
    headers: { "content-length": String(1024 * 1024 + 1) },
    body: "x"
  });
  const result = await guard(request);
  assert.equal(result.ok, false);
  assert.equal(result.response.status, 413);
});
