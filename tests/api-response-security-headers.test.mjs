import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

function loadHeaderFinalizer() {
  const start = source.indexOf("function applyApiSecurityHeaders(response,request){");
  const end = source.indexOf("\n}\n", start);
  assert.notEqual(start, -1, "central response-header finalizer must exist");
  assert.ok(end > start, "central response-header finalizer must be complete");
  const implementation = source.slice(start, end + 2);
  return runInNewContext(`(${implementation})`, { Headers, Response, URL });
}

test("central API response hardening sets baseline browser and cache headers", () => {
  const start = source.indexOf("function applyApiSecurityHeaders(response,request){");
  const end = source.indexOf("\n}\n", start);
  assert.notEqual(start, -1);
  assert.ok(end > start);
  const helper = source.slice(start, end);
  for (const header of [
    "x-content-type-options",
    "x-frame-options",
    "referrer-policy",
    "permissions-policy",
    "cache-control",
    "x-permitted-cross-domain-policies",
    "cross-origin-opener-policy",
    "cross-origin-resource-policy"
  ]) assert.ok(helper.includes(header), `missing ${header}`);
  assert.match(helper, /strict-transport-security/);
  assert.match(helper, /protocol==='https:'/);
});

test("response finalizer emits exact header values and preserves status, body, and existing headers", async () => {
  const finalize = loadHeaderFinalizer();
  const original = new Response(JSON.stringify({ ok: false, error: "DENIED" }), {
    status: 403,
    statusText: "Forbidden",
    headers: { "content-type": "application/json", "x-request-id": "req-test-1" }
  });
  const result = finalize(original, { url: "https://api.example.test/private" });
  assert.equal(result.status, 403);
  assert.equal(result.statusText, "Forbidden");
  assert.equal(result.headers.get("content-type"), "application/json");
  assert.equal(result.headers.get("x-request-id"), "req-test-1");
  assert.deepEqual(await result.json(), { ok: false, error: "DENIED" });
  const expected = {
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "permissions-policy": "geolocation=(),camera=(),microphone=()",
    "cache-control": "no-store",
    "x-permitted-cross-domain-policies": "none",
    "cross-origin-opener-policy": "same-origin",
    "cross-origin-resource-policy": "same-origin",
    "strict-transport-security": "max-age=31536000; includeSubDomains"
  };
  for (const [name, value] of Object.entries(expected)) {
    assert.equal(result.headers.get(name), value, `unexpected ${name}`);
  }
});

test("HTTP responses do not receive a new HSTS header", () => {
  const finalize = loadHeaderFinalizer();
  const result = finalize(new Response("ok"), { url: "http://api.example.test/health" });
  assert.equal(result.headers.get("strict-transport-security"), null);
});

test("outer API middleware hardens every early and normal response path", () => {
  const start = source.lastIndexOf("handle = async function(request,env){");
  const end = source.indexOf("\n};", start);
  assert.notEqual(start, -1);
  assert.ok(end > start);
  const wrapper = source.slice(start, end);
  assert.ok(wrapper.includes("applyApiSecurityHeaders"));
  for (const marker of [
    "ORIGIN_NOT_ALLOWED",
    "METHOD_NOT_ALLOWED",
    "AUTHENTICATED_VALIDATION_REQUIRED",
    "boundedBody.response",
    "DATABASE_UNAVAILABLE",
    "rate.response",
    "strictProductionAudit",
    "__procheliaProductionSafetyHandle",
    "PRODUCTION_SAFETY_ERROR"
  ]) {
    const index = wrapper.lastIndexOf(marker);
    assert.notEqual(index, -1, `missing response path ${marker}`);
    const returnIndex = wrapper.lastIndexOf("return", index);
    assert.ok(returnIndex >= 0, `missing return for ${marker}`);
    const returnExpression = wrapper.slice(returnIndex, index + marker.length);
    assert.ok(returnExpression.includes("applyApiSecurityHeaders"), `response path not hardened: ${marker}`);
  }
});

test("security headers helper does not expose cacheable private API responses", () => {
  const finalize = loadHeaderFinalizer();
  const result = finalize(new Response("private"), { url: "https://api.example.test/private" });
  assert.equal(result.headers.get("cache-control"), "no-store");
  assert.equal(result.headers.get("x-frame-options"), "DENY");
  assert.equal(result.headers.get("x-content-type-options"), "nosniff");
});
