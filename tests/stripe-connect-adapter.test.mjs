import test from "node:test";
import assert from "node:assert/strict";
import {
  createMissionPaymentIntent,
  createMissionTransfer,
  createMissionRefund
} from "../src/stripe-connect-adapter.js";

const env = { STRIPE_SECRET_KEY: "sk_test_unit_test_only" };

test("refund rejects an explicitly supplied invalid amount instead of silently issuing a full refund", async () => {
  for (const amountCents of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, NaN]) {
    await assert.rejects(
      createMissionRefund(env, { paymentIntentId: "pi_test", transactionId: "txn_test", amountCents }),
      { message: "STRIPE_REFUND_INPUT_INVALID" }
    );
  }
});

test("refund may omit amount only when a full refund is intentional", async () => {
  const originalFetch = globalThis.fetch;
  let requestBody;
  globalThis.fetch = async (_url, init) => {
    requestBody = new URLSearchParams(init.body);
    return new Response(JSON.stringify({ id: "re_test" }), { status: 200 });
  };
  try {
    const result = await createMissionRefund(env, {
      paymentIntentId: "pi_test",
      transactionId: "txn_test"
    });
    assert.equal(result.id, "re_test");
    assert.equal(requestBody.get("payment_intent"), "pi_test");
    assert.equal(requestBody.has("amount"), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("payment intent rejects missing transfer group before calling Stripe", async () => {
  await assert.rejects(
    createMissionPaymentIntent(env, {
      amountCents: 2500,
      transactionId: "txn_test",
      missionId: "mission_test",
      clientId: "client_test",
      intervenantId: "provider_test"
    }),
    { message: "STRIPE_PAYMENT_INTENT_INPUT_INVALID" }
  );
});

test("transfer rejects missing mission or transfer group before calling Stripe", async () => {
  await assert.rejects(
    createMissionTransfer(env, {
      amountCents: 1500,
      connectedAccountId: "acct_test",
      sourceChargeId: "ch_test",
      transactionId: "txn_test",
      missionId: "mission_test"
    }),
    { message: "STRIPE_TRANSFER_INPUT_INVALID" }
  );
});
