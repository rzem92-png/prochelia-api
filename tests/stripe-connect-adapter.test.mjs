import test from "node:test";
import assert from "node:assert/strict";
import {
  createMissionPaymentIntent,
  createMissionTransfer,
  createMissionRefund,
  createExpressConnectedAccount,
  createConnectedAccountLink,
  getRecipientTransferCapability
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


test("new French marketplace connected accounts use Accounts v2 recipient configuration", async () => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, init) => {
    request = { url, init, body: JSON.parse(init.body) };
    return new Response(JSON.stringify({ id: "acct_test_v2" }), { status: 200 });
  };
  try {
    const result = await createExpressConnectedAccount(env, {
      accountToken: "ctok_test_fr",
      userId: "provider_123"
    });
    assert.equal(result.id, "acct_test_v2");
    assert.equal(request.url, "https://api.stripe.com/v2/core/accounts");
    assert.equal(request.init.headers["Stripe-Version"], "2026-12-16.endive");
    assert.equal(request.init.headers["Idempotency-Key"], "belybuz-connect-v2-account-provider_123");
    assert.equal(request.body.dashboard, "express");
    assert.deepEqual(request.body.identity, { country: "FR" });
    assert.equal(request.body.account_token, "ctok_test_fr");
    assert.deepEqual(request.body.include, ["configuration.recipient", "defaults"]);
    assert.equal("contact_email" in request.body, false);
    assert.equal("display_name" in request.body, false);
    assert.equal(request.body.configuration.recipient.capabilities.stripe_balance.stripe_transfers.requested, true);
    assert.deepEqual(request.body.defaults.responsibilities, {
      fees_collector: "application",
      losses_collector: "application"
    });
    assert.equal("type" in request.body, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("connected account onboarding links use the Accounts v2 endpoint", async () => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, init) => {
    request = { url, init, body: JSON.parse(init.body) };
    return new Response(JSON.stringify({ url: "https://connect.stripe.test/onboard" }), { status: 200 });
  };
  try {
    const result = await createConnectedAccountLink(env, {
      accountId: "acct_test_v2",
      refreshUrl: "https://belybuz.example/refresh",
      returnUrl: "https://belybuz.example/return"
    });
    assert.equal(result.url, "https://connect.stripe.test/onboard");
    assert.equal(request.url, "https://api.stripe.com/v2/core/account_links");
    assert.equal(request.body.account, "acct_test_v2");
    assert.equal(request.body.use_case.type, "account_onboarding");
    assert.equal(request.body.use_case.account_onboarding.refresh_url, "https://belybuz.example/refresh");
    assert.equal(request.body.use_case.account_onboarding.return_url, "https://belybuz.example/return");
    assert.deepEqual(request.body.use_case.account_onboarding.collection_options, { fields: "currently_due" });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("recipient transfer capability must be explicitly active", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    assert.equal(url, "https://api.stripe.com/v2/core/accounts/acct_test_v2?include[]=configuration.recipient");
    assert.equal(init.method, "GET");
    return new Response(JSON.stringify({
      id: "acct_test_v2",
      configuration: { recipient: { capabilities: { stripe_balance: { stripe_transfers: { status: "pending" } } } } }
    }), { status: 200 });
  };
  try {
    const result = await getRecipientTransferCapability(env, "acct_test_v2");
    assert.equal(result.status, "pending");
    assert.equal(result.transfersActive, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("mission transfer is blocked before the transfer endpoint unless recipient capability is active", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, method: init.method });
    return new Response(JSON.stringify({
      id: "acct_test_v2",
      configuration: { recipient: { capabilities: { stripe_balance: { stripe_transfers: { status: "pending" } } } } }
    }), { status: 200 });
  };
  try {
    await assert.rejects(
      createMissionTransfer(env, {
        amountCents: 1500,
        connectedAccountId: "acct_test_v2",
        sourceChargeId: "ch_test",
        transactionId: "txn_test",
        missionId: "mission_test",
        transferGroup: "mission_test"
      }),
      { message: "STRIPE_RECIPIENT_TRANSFERS_NOT_ACTIVE" }
    );
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://api.stripe.com/v2/core/accounts/acct_test_v2?include[]=configuration.recipient");
    assert.equal(calls[0].method, "GET");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
