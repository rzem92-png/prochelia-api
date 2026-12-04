import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

test("central response finalizer applies baseline security headers and no-store", () => {
  const start = source.indexOf("function finalizeSecurityResponse(response,request){");
  const end = source.indexOf("\n}\n", start);
  assert.notEqual(start, -1);
  const implementation = source.slice(start, end + 3);
  const finalize = runInNewContext(`(${implementation})`, { Headers, Response, URL });
  const request = new Request("https://api.example.test/api/private");
  const response = finalize(new Response("ok"), request);
  for (const [name, value] of Object.entries({
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "permissions-policy": "geolocation=(self),camera=(),microphone=()",
    "cross-origin-resource-policy": "same-origin",
    "x-permitted-cross-domain-policies": "none",
    "cache-control": "no-store",
    "strict-transport-security": "max-age=31536000; includeSubDomains"
  })) assert.equal(response.headers.get(name), value, name);
});

test("central response finalizer applies to every outer middleware return path", () => {
  const start = source.indexOf("handle = async function(request,env){", source.indexOf("const __procheliaProductionSafetyHandle = handle;"));
  const end = source.indexOf("\n};", start);
  assert.ok(start > 0 && end > start);
  const wrapper = source.slice(start, end);
  assert.ok(wrapper.includes("finalizeSecurityResponse"));
  assert.doesNotMatch(wrapper, /return json\(/);
  assert.doesNotMatch(wrapper, /return rate\.response/);
  assert.doesNotMatch(wrapper, /return boundedBody\.response/);
  assert.match(wrapper, /finalizeSecurityResponse\(await __procheliaProductionSafetyHandle\(request,env\),request\)/);
  assert.match(wrapper, /catch\(e\)\s*\{\s*return finalizeSecurityResponse/);
});

test("HTTP responses preserve their status and body when security headers are added", async () => {
  const start = source.indexOf("function finalizeSecurityResponse(response,request){");
  const end = source.indexOf("\n}\n", start);
  const finalize = runInNewContext(`(${source.slice(start, end + 3)})`, { Headers, Response, URL });
  const request = new Request("https://api.example.test/private");
  const response = finalize(new Response("forbidden", { status: 403 }), request);
  assert.equal(response.status, 403);
  assert.equal(await response.text(), "forbidden");
});
