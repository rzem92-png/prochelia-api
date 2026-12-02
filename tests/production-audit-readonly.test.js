import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("productionConfigCheck is non-mutating unless persist=true is explicitly requested", () => {
  const start = source.indexOf("async function productionConfigCheck");
  const end = source.indexOf("\nasync function finalProductionAudit", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const body = source.slice(start, end);
  assert.match(body, /persist = false/);
  assert.match(body, /if \(persist && finalHardeningReady\) \{/);
  assert.match(body, /for\(const c of checks\) await env\.DB\.prepare/);
});

test("GET final audit handler is read-only", () => {
  const start = source.indexOf("async function finalProductionAudit");
  const end = source.indexOf("async function copilotNextActions", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const body = source.slice(start, end);
  assert.ok(!body.includes("await journal("));
  assert.doesNotMatch(body, /INSERT INTO system_config_checks/);
  assert.match(body, /GET audit endpoint is intentionally read-only/);
});

test("production traffic gate requires independent release evidence and the bounded HMAC key", () => {
  const start = source.indexOf("async function strictProductionAudit");
  const end = source.indexOf("const __procheliaProductionSafetyHandle", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const body = source.slice(start, end);
  for (const code of [
    "PSP_ADAPTER",
    "PSP_SANDBOX_E2E",
    "BACKUP_RESTORE_E2E",
    "TENANT_ISOLATION",
    "SECURITY_LEGAL_REVIEW",
    "LOAD_RECOVERY",
    "HUMAN_RELEASE_APPROVAL",
    "RATE_LIMIT_HASH_KEY"
  ]) assert.ok(body.includes(code), "missing production blocker: " + code);
  assert.ok(body.includes("env.RATE_LIMIT_HASH_SECRET.length>=32"));
  assert.ok(body.includes("env.RATE_LIMIT_HASH_SECRET.length<=512"));
  assert.ok(body.includes("'BACKUP_R2','RATE_LIMIT_HASH_KEY','PSP_ADAPTER'"));
  assert.ok(body.includes("'BACKUP_R2','RATE_LIMIT_HASH_KEY'].includes(x.code)"));
  assert.ok(body.includes("releaseEvidence.every(x=>x.status==='OK')"));
  assert.ok(body.includes("ready_for_real_traffic:overall"));
});
