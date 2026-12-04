import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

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
  const start = source.indexOf("function applyApiSecurityHeaders(response,request){");
  const end = source.indexOf("\n}\n", start);
  const helper = source.slice(start, end);
  assert.match(helper, /headers\.set\('cache-control','no-store'\)/);
  assert.match(helper, /headers\.set\('x-frame-options','DENY'\)/);
  assert.match(helper, /headers\.set\('x-content-type-options','nosniff'\)/);
});
