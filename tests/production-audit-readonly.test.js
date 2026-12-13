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
  assert.match(body, /if \(persist\) \{/);
  assert.match(body, /if \(persist\) for\(const c of checks\)/);
});

test("GET production audit handler remains read-only", () => {
  const start = source.indexOf("async function finalProductionAudit");
  const end = source.indexOf("\nasync function copilotNextActions", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const body = source.slice(start, end);
  assert.doesNotMatch(body, /await journal\(/);
  assert.doesNotMatch(body, /INSERT INTO system_config_checks/);
  assert.match(body, /GET audit endpoint is intentionally read-only/);
});

test("production traffic gate requires independent release evidence and a real PSP adapter", () => {
  const start = source.indexOf("async function strictProductionAudit");
  const end = source.indexOf("\nconst __procheliaProductionSafetyHandle", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const body = source.slice(start, end);
  for (const code of [
    "PSP_ADAPTER", "PSP_SANDBOX_E2E", "BACKUP_RESTORE_E2E", "TENANT_ISOLATION",
    "BELYBUZ_API_UI_E2E", "TRUST_MODERATION_E2E", "CHILD_SAFETY_E2E",
    "ZERO_DISCRIMINATION_E2E", "ACCESSIBILITY_E2E", "CONTENT_INTEGRITY_E2E",
    "LIVE_GIFT_E2E", "PRODUCT_CHECKOUT_E2E", "SERVICE_PAYMENT_E2E",
    "REFUND_DISPUTE_E2E", "WEBHOOK_LEDGER_RECONCILIATION", "SELLER_PAYOUT_E2E",
    "SECURITY_LEGAL_REVIEW", "LOAD_RECOVERY", "HUMAN_RELEASE_APPROVAL"
  ]) assert.ok(body.includes(code), \`missing production blocker: \${code}\`);
  assert.match(body, /paymentsConfigured\(env\)/);
  assert.match(body, /releaseEvidence\.every\(x=>x\.status==='OK'\)/);
  assert.match(body, /ready_for_real_traffic:overall/);
});

test("all BELYBUZ TRUST and equal-treatment gates are explicit and fail closed", () => {
  const start = source.indexOf("async function strictProductionAudit");
  const end = source.indexOf("\nconst __procheliaProductionSafetyHandle", start);
  const body = source.slice(start, end);
  for (const code of [
    "BELYBUZ_API_UI_E2E", "TRUST_MODERATION_E2E", "CHILD_SAFETY_E2E",
    "ZERO_DISCRIMINATION_E2E", "ACCESSIBILITY_E2E", "CONTENT_INTEGRITY_E2E"
  ]) assert.match(body, new RegExp(code + ".*NOT_VERIFIED"));
});

test("commerce payment E2E evidence remains explicitly blocked until independently verified", () => {
  const start = source.indexOf("async function strictProductionAudit");
  const end = source.indexOf("\nconst __procheliaProductionSafetyHandle", start);
  const body = source.slice(start, end);
  for (const code of [
    "LIVE_GIFT_E2E", "PRODUCT_CHECKOUT_E2E", "SERVICE_PAYMENT_E2E",
    "REFUND_DISPUTE_E2E", "WEBHOOK_LEDGER_RECONCILIATION", "SELLER_PAYOUT_E2E"
  ]) assert.match(body, new RegExp(code + ".*NOT_VERIFIED"));
});
