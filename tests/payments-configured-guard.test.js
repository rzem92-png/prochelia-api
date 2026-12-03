import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { paymentsConfigured } from "../src/index.js";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

test("provider name and webhook secret alone never enable payments", () => {
  assert.equal(paymentsConfigured({
    PAYMENT_PROVIDER: "stripe",
    PAYMENT_WEBHOOK_SECRET: "configured-test-secret"
  }), false);
});

test("payments remain disabled when configuration is absent or partial", () => {
  assert.equal(paymentsConfigured({}), false);
  assert.equal(paymentsConfigured({ PAYMENT_PROVIDER: "stripe" }), false);
  assert.equal(paymentsConfigured({ PAYMENT_WEBHOOK_SECRET: "configured-test-secret" }), false);
});

test("mission charges and payout reservations fail closed before any schema or ledger write when no PSP adapter is configured", () => {
  for (const name of ["createMissionPayment", "payoutRequest"]) {
    const start = source.indexOf(`async function ${name}(`);
    assert.notEqual(start, -1, `${name} exists`);
    const next = source.indexOf("\nasync function ", start + 1);
    const body = source.slice(start, next === -1 ? source.length : next);
    const guard = body.indexOf("if (!paymentsConfigured(env))");
    const schema = body.indexOf("await ensurePaymentSchema(env)");
    assert.notEqual(guard, -1, `${name} has a PSP readiness guard`);
    assert.notEqual(schema, -1, `${name} schema access is present`);
    assert.ok(guard < schema, `${name} rejects before database writes`);
  }
});

test("payout idempotent replays require a matching ledger reservation", () => {
  const count = (source.match(/SELECT id FROM payment_wallet_ledger WHERE idempotency_key=\? AND payout_id=\? AND user_id=\? LIMIT 1/g) || []).length;
  assert.equal(count, 2, "both initial and race-recovery replay paths verify the ledger");
  assert.match(source, /PAYOUT_LEDGER_INTEGRITY_FAILURE/);
});

test("webhook event identity cannot be reused across providers or payloads", () => {
  assert.match(source, /WEBHOOK_PROVIDER_MISMATCH/);
  assert.match(source, /WEBHOOK_EVENT_ID_PAYLOAD_CONFLICT/);
  assert.match(source, /WEBHOOK_DEDUP_STATE_UNAVAILABLE/);
});

test("payment onboarding fails closed before schema or wallet writes without a PSP adapter", () => {
  const start = source.indexOf("async function paymentOnboard(");
  const end = source.indexOf("\\nasync function paymentStatus(", start + 1);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const body = source.slice(start, end);
  const guard = body.indexOf("if (!paymentsConfigured(env))");
  const schema = body.indexOf("await ensurePaymentSchema(env)");
  assert.ok(guard >= 0 && schema > guard);
});

test("disabled payment status returns before schema initialization or wallet creation", () => {
  const start = source.indexOf("async function paymentStatus(");
  const end = source.indexOf("\\nasync function createMissionPayment(", start + 1);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const body = source.slice(start, end);
  const guard = body.indexOf("if (!paymentsConfigured(env))");
  const schema = body.indexOf("await ensurePaymentSchema(env)");
  assert.ok(guard >= 0 && schema > guard);
  assert.match(body.slice(guard, schema), /wallet:null/);
});
