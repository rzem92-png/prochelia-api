import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("production rate limiter never creates schema on a live request", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const start = source.indexOf("async function productionRateLimit(request,env){");
  const end = source.indexOf("\nasync function strictProductionAudit", start);
  assert.ok(start >= 0 && end > start);
  const handler = source.slice(start, end);
  assert.doesNotMatch(handler, /ensureFinalHardeningSchema\s*\(/);
  assert.doesNotMatch(handler, /productionSafetySchema\s*\(/);
  assert.match(handler, /RATE_LIMIT_SCHEMA_MIGRATION_REQUIRED/);
  assert.match(handler, /sqlite_master/);
  assert.match(handler, /if\(auditSchema\?\.ready\)/);
});


test("authentication mutations are covered by the strict persistent rate-limit bucket", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const start = source.indexOf("async function productionRateLimit(request,env){");
  const end = source.indexOf("\nasync function strictProductionAudit", start);
  assert.ok(start >= 0 && end > start);
  const handler = source.slice(start, end);
  assert.match(handler, /path\.startsWith\('\/api\/auth\/'\)/);
  assert.match(handler, /const limit=sensitive \? 20 : 120/);
  assert.match(handler, /const windowSeconds=60/);
  assert.match(handler, /security_rate_limits/);
  assert.match(handler, /if\(count>limit\)/);
});


test("persistent rate-limit increments are atomic under concurrent requests", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const start = source.indexOf("async function productionRateLimit(request,env){");
  const end = source.indexOf("\\nasync function strictProductionAudit", start);
  assert.ok(start >= 0 && end > start);
  const handler = source.slice(start, end);
  assert.match(handler, /ON CONFLICT\\(bucket,subject_hash,window_start\\)/);
  assert.match(handler, /DO UPDATE SET request_count=security_rate_limits\\.request_count\\+1/);
  assert.match(handler, /RETURNING request_count/);
  assert.match(handler, /RATE_LIMIT_STORAGE_UNAVAILABLE/);
  assert.doesNotMatch(handler, /SELECT request_count FROM security_rate_limits/);
  assert.doesNotMatch(handler, /UPDATE security_rate_limits SET request_count/);
});
