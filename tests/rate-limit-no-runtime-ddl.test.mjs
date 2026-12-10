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
