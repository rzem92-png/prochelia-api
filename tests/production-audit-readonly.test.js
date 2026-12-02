import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

function functionBody(name, endMarker = "\nasync function ") {
  const start = source.indexOf("async function " + name);
  assert.notEqual(start, -1, "missing function " + name);
  const end = source.indexOf(endMarker, start + 10);
  return source.slice(start, end === -1 ? source.length : end);
}

test("productionConfigCheck defaults to read-only and guards every persistence operation", () => {
  const body = functionBody("productionConfigCheck");
  assert.match(body, /persist = false/);
  const guard = body.indexOf("if (persist && finalHardeningReady) {");
  assert.notEqual(guard, -1, "persistence guard missing");
  for (const write of ["registerIntegration(env", "INSERT INTO system_config_checks"]) {
    const position = body.indexOf(write);
    assert.notEqual(position, -1, "expected guarded write missing: " + write);
    assert.ok(position > guard, "write occurs before explicit persistence guard: " + write);
  }
  assert.doesNotMatch(body.slice(0, guard), /\b(?:INSERT|UPDATE|DELETE)\b/i);
  assert.match(body, /code:'PAYMENT_TENANT_SCOPE',status:await paymentSchemaReady\(env\.DB\)\?'OK':'MISSING'/);
  assert.match(body, /code:'RATE_LIMIT_HASH_KEY'/);
  assert.match(body, /'RATE_LIMIT_HASH_KEY'\]/);
});

test("GET production audit handlers are read-only", () => {
  const finalAudit = functionBody("finalProductionAudit");
  const strictAudit = functionBody("strictProductionAudit", "\n// Normalize fail-closed");
  for (const body of [finalAudit, strictAudit]) {
    assert.doesNotMatch(body, /await journal\(/);
    assert.doesNotMatch(body, /INSERT INTO system_config_checks/);
    assert.doesNotMatch(body, /\b(?:INSERT|UPDATE|DELETE)\b/i);
  }
  assert.match(finalAudit, /productionConfigCheck\(env\)/);
  assert.match(strictAudit, /GET production-check is read-only/);
});

test("systemAudit GET handler is read-only", () => {
  const body = functionBody("systemAudit");
  assert.doesNotMatch(body, /\b(?:INSERT|UPDATE|DELETE)\b/i);
  assert.doesNotMatch(body, /await journal\(/);
});

test("production traffic gate requires independent release evidence, PSP adapter and HMAC key", () => {
  const body = functionBody("strictProductionAudit", "\n// Normalize fail-closed");
  for (const code of [
    "RATE_LIMIT_HASH_KEY",
    "PSP_ADAPTER",
    "PSP_SANDBOX_E2E",
    "BACKUP_RESTORE_E2E",
    "TENANT_ISOLATION",
    "SECURITY_LEGAL_REVIEW",
    "LOAD_RECOVERY",
    "HUMAN_RELEASE_APPROVAL"
  ]) assert.ok(body.includes(code), "missing production blocker: " + code);
  assert.match(body, /RATE_LIMIT_HASH_SECRET/);
  assert.match(body, /RATE_LIMIT_HASH_KEY/);
  assert.match(body, /paymentsConfigured\(env\)/);
  assert.match(body, /releaseEvidence\.every\(x=>x\.status==='OK'\)/);
  assert.match(body, /ready_for_real_traffic:overall/);
});
