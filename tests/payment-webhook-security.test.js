import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { verifyWebhookSignature } from "../src/index.js";

globalThis.crypto ??= webcrypto;

const secret = "test-webhook-secret-not-for-production";
const payload = JSON.stringify({ id: "evt_test_001", type: "payment_succeeded", data: { transaction_id: "tx_test_001" } });
const sign = (body = payload) => createHmac("sha256", secret).update(body).digest("base64url");

test("webhook signature rejects requests when no secret is configured", async () => {
  const request = new Request("https://example.test/api/payments/webhook", { method: "POST" });
  assert.equal(await verifyWebhookSignature(request, {}, payload), false);
});

test("webhook signature rejects a missing signature", async () => {
  const request = new Request("https://example.test/api/payments/webhook", { method: "POST" });
  assert.equal(await verifyWebhookSignature(request, { PAYMENT_WEBHOOK_SECRET: secret }, payload), false);
});

test("webhook signature rejects malformed and incorrect signatures", async () => {
  for (const signature of ["bad", "sha256=bad", "A".repeat(43)]) {
    const request = new Request("https://example.test/api/payments/webhook", { method: "POST", headers: { "x-prochelia-signature": signature } });
    assert.equal(await verifyWebhookSignature(request, { PAYMENT_WEBHOOK_SECRET: secret }, payload), false);
  }
});

test("webhook signature accepts the exact HMAC-SHA256 base64url digest", async () => {
  const request = new Request("https://example.test/api/payments/webhook", { method: "POST", headers: { "x-prochelia-signature": sign() } });
  assert.equal(await verifyWebhookSignature(request, { PAYMENT_WEBHOOK_SECRET: secret }, payload), true);
});

test("webhook signature accepts the sha256= prefix and rejects a changed payload", async () => {
  const request = new Request("https://example.test/api/payments/webhook", { method: "POST", headers: { "x-webhook-signature": `sha256=${sign()}` } });
  assert.equal(await verifyWebhookSignature(request, { PAYMENT_WEBHOOK_SECRET: secret }, payload), true);
  assert.equal(await verifyWebhookSignature(request, { PAYMENT_WEBHOOK_SECRET: secret }, payload + " "), false);
});

test("webhook handler relies on atomic DB audit and fails closed on duplicate audit gaps",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  const start=source.indexOf("async function paymentWebhook(");
  const end=source.indexOf("\nasync function openPaymentDispute",start+1);
  assert.notEqual(start,-1);
  assert.notEqual(end,-1);
  const body=source.slice(start,end);
  assert.match(source,/trg_payment_webhook_atomic_processed_audit/);
  assert.match(body,/WEBHOOK_AUDIT_INTEGRITY_FAILURE/);
  assert.match(body,/SELECT event_type,payload_hash,processed FROM payment_webhook_events/);
  assert.match(source,/trg_payment_webhook_validate_insert/);
  assert.match(source,/PAYMENT_WEBHOOK_AUDIT_ATOMIC_FAILED/);
  assert.doesNotMatch(body,/UPDATE payment_webhook_events SET processed/);
  assert.doesNotMatch(body,/paymentAudit\(env,'PSP_WEBHOOK_PROCESSED'/);
});
