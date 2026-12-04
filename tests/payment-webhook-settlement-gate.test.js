import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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


test("webhook handler contains no legacy direct financial settlement writes", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const start = source.indexOf("async function paymentWebhook(request, env) {");
  const end = source.indexOf("\nasync function openPaymentDispute", start);
  assert.notEqual(start, -1, "paymentWebhook must exist");
  assert.notEqual(end, -1, "paymentWebhook boundary must exist");
  const body = source.slice(start, end);
  const gate = body.indexOf("if (requiresAtomicFinancialSettlement(type))");
  const schema = body.indexOf("await ensurePaymentSchema(env)");
  assert.ok(gate >= 0 && schema > gate, "financial settlement hard-stop must run before any schema/database access");
  assert.doesNotMatch(body, /UPDATE\s+(wallets|payment_transactions|payout_requests)\s+SET/i, "webhook must not bypass the append-only wallet ledger");
  assert.doesNotMatch(body, /available_cents\s*=|reserved_cents\s*=|paid_cents\s*=/i);
});


test("only explicitly allowlisted non-financial webhook events may pass the settlement hard-stop", async () => {
  const { isSupportedNonFinancialWebhookEvent } = await import("../src/index.js");
  assert.equal(isSupportedNonFinancialWebhookEvent("account.updated"), true);
  assert.equal(isSupportedNonFinancialWebhookEvent("customer.updated"), true);
  for (const type of ["payment_intent.processing", "charge.dispute.created", "transfer.created", "unknown.future.event", "", null]) {
    assert.equal(isSupportedNonFinancialWebhookEvent(type), false, String(type));
  }
});
