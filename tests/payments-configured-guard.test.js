import test from "node:test";
import assert from "node:assert/strict";
import { paymentsConfigured, requiresAtomicFinancialSettlement } from "../src/index.js";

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

test("financial webhook event types remain fail-closed pending atomic ledger settlement", () => {
  for (const type of [
    "payment_succeeded",
    "charge_succeeded",
    "payment_failed",
    "charge_failed",
    "payment_refunded",
    "payout_paid",
    "payout_failed",
    "payout_canceled"
  ]) {
    assert.equal(requiresAtomicFinancialSettlement(type), true, type);
  }
  for (const type of ["account.updated", "customer.updated", "unknown_event", ""]) {
    assert.equal(requiresAtomicFinancialSettlement(type), false, type);
  }
});
