import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, webcrypto } from "node:crypto";
import {
  createStripeMissionPaymentIntent,
  createStripeMissionTransfer,
  createStripeOnboardingLink,
  createStripeRecipientAccount,
  stripeSandboxConfigured,
  verifyStripeWebhookSignature
} from "../src/stripe-connect.js";

globalThis.crypto ??= webcrypto;
const env = { PAYMENT_ENV: "sandbox", STRIPE_CONNECT_SANDBOX_ENABLED: "true", STRIPE_SECRET_KEY: "sk_test_unit_test_key" };
const mockFetch = (response, calls) => async (url, init) => {
  calls.push({ url, init });
  return new Response(JSON.stringify(response), { status: 200, headers: { "content-type": "application/json" } });
};

test("Stripe adapter requires an explicit sandbox flag and a test key", () => {
  assert.equal(stripeSandboxConfigured(env), true);
  assert.equal(stripeSandboxConfigured({ ...env, PAYMENT_ENV: "live" }), false);
  assert.equal(stripeSandboxConfigured({ ...env, STRIPE_SECRET_KEY: "sk_live_never" }), false);
  assert.equal(stripeSandboxConfigured({ ...env, STRIPE_CONNECT_SANDBOX_ENABLED: "false" }), false);
});

test("creates a v2 recipient account with marketplace liability and transfer capability", async () => {
  const calls = [];
  await createStripeRecipientAccount(env, {
    contactEmail: "provider@example.test", country: "FR", displayName: "Provider Test"
  }, { idempotencyKey: "account-user-1", fetchImpl: mockFetch({ id: "acct_test_1" }, calls) });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.stripe.com/v2/core/accounts");
  assert.equal(calls[0].init.headers["Stripe-Version"], "2026-09-30.preview");
  assert.equal(calls[0].init.headers["Idempotency-Key"], "account-user-1");
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.configuration.recipient.capabilities.stripe_balance.stripe_transfers.requested, true);
  assert.equal(body.defaults.responsibilities.losses_collector, "application");
  assert.equal(body.dashboard, "express");
});

test("creates one-time onboarding link without returning or logging secrets", async () => {
  const calls = [];
  const result = await createStripeOnboardingLink(env, {
    accountId: "acct_test_1",
    refreshUrl: "https://preview.example.test/payments/refresh",
    returnUrl: "https://preview.example.test/payments/return"
  }, { idempotencyKey: "onboard-user-1", fetchImpl: mockFetch({ url: "https://connect.stripe.test/one-time" }, calls) });
  assert.equal(result.url, "https://connect.stripe.test/one-time");
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.use_case.type, "account_onboarding");
  assert.equal(body.use_case.account_onboarding.collection_options.fields, "eventually_due");
});

test("rejects insecure Stripe onboarding redirect URLs before calling Stripe", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; throw new Error("unexpected network call"); };
  const valid = { accountId: "acct_test_1", refreshUrl: "https://preview.example.test/refresh", returnUrl: "https://preview.example.test/return" };
  await assert.rejects(() => createStripeOnboardingLink(env, { ...valid, refreshUrl: "http://preview.example.test/refresh" }, { idempotencyKey: "bad-http", fetchImpl }), { message: "INVALID_ONBOARDING_URL" });
  await assert.rejects(() => createStripeOnboardingLink(env, { ...valid, returnUrl: "https://user:pass@preview.example.test/return" }, { idempotencyKey: "bad-credentials", fetchImpl }), { message: "INVALID_ONBOARDING_URL" });
  assert.equal(calls, 0);
});
test("creates a platform PaymentIntent with EUR and mission metadata, not an immediate transfer", async () => {
  const calls = [];
  await createStripeMissionPaymentIntent(env, {
    amountCents: 12500, missionId: "mission-7", transactionId: "tx-7"
  }, { idempotencyKey: "payment-tx-7", fetchImpl: mockFetch({ id: "pi_test_7" }, calls) });
  const params = new URLSearchParams(calls[0].init.body);
  assert.equal(params.get("amount"), "12500");
  assert.equal(params.get("currency"), "eur");
  assert.equal(params.get("transfer_group"), "mission_mission-7");
  assert.equal(params.get("metadata[transaction_id]"), "tx-7");
  assert.equal(params.get("transfer_data[destination]"), null);
});

test("creates a separate transfer only with an explicit destination and idempotency key", async () => {
  const calls = [];
  await createStripeMissionTransfer(env, {
    amountCents: 9900, destinationAccountId: "acct_test_provider",
    missionId: "mission-7", transactionId: "tx-7", sourceTransactionId: "ch_test_7"
  }, { idempotencyKey: "transfer-tx-7", fetchImpl: mockFetch({ id: "tr_test_7" }, calls) });
  const params = new URLSearchParams(calls[0].init.body);
  assert.equal(params.get("destination"), "acct_test_provider");
  assert.equal(params.get("source_transaction"), "ch_test_7");
  assert.equal(params.get("amount"), "9900");
});

test("rejects malformed or unsafe amounts and never calls Stripe", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; throw new Error("unexpected network call"); };
  await assert.rejects(() => createStripeMissionPaymentIntent(env, {
    amountCents: 0, missionId: "m", transactionId: "t"
  }, { idempotencyKey: "k", fetchImpl }));
  await assert.rejects(() => createStripeMissionTransfer(env, {
    amountCents: -1, destinationAccountId: "acct_x", missionId: "m", transactionId: "t"
  }, { idempotencyKey: "k", fetchImpl }));
  assert.equal(calls, 0);
});

test("verifies Stripe-Signature HMAC and enforces timestamp tolerance", async () => {
  const body = JSON.stringify({ id: "evt_test_1", type: "payment_intent.succeeded" });
  const secret = "whsec_unit_test";
  const timestamp = 1800000000;
  const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
  const header = `t=${timestamp},v1=${signature}`;
  assert.equal(await verifyStripeWebhookSignature(body, header, secret, { nowSeconds: timestamp }), true);
  const nonStripeBase64 = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("base64");
  assert.equal(await verifyStripeWebhookSignature(body, `t=${timestamp},v1=${nonStripeBase64}`, secret, { nowSeconds: timestamp }), false);
  assert.equal(await verifyStripeWebhookSignature(body + " ", header, secret, { nowSeconds: timestamp }), false);
  assert.equal(await verifyStripeWebhookSignature(body, header, secret, { nowSeconds: timestamp + 301 }), false);
});
