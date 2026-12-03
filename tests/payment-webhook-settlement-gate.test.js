import test from "node:test";
import assert from "node:assert/strict";
import { requiresAtomicFinancialSettlement } from "../src/index.js";

test("all payment and payout finalization events require the atomic settlement ledger", () => {
  for (const type of [
    "payment_succeeded","charge_succeeded","payment_failed","charge_failed","payment_refunded",
    "payout_processing","payout_paid","payout_failed","payout_canceled",
    "payment_intent.succeeded","payment_intent.payment_failed","payment_intent.canceled",
    "charge.succeeded","charge.failed","charge.refunded","refund.created","refund.updated",
    "payout.created","payout.updated","payout.paid","payout.failed","payout.canceled"
  ]) {
    assert.equal(requiresAtomicFinancialSettlement(type), true, type);
  }
});

test("non-financial and unknown event types are not classified as settlement events", () => {
  for (const type of ["customer.updated","account.updated","",null,undefined]) {
    assert.equal(requiresAtomicFinancialSettlement(type), false, String(type));
  }
});
