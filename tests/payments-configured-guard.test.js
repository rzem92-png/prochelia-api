import test from "node:test";
import assert from "node:assert/strict";
import { paymentsConfigured } from "../src/index.js";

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

test("Stripe Sandbox and live-looking credentials cannot enable money movement without a reviewed adapter", () => {
  const configurations = [
    { PAYMENT_PROVIDER: "stripe", PAYMENT_ENV: "sandbox", STRIPE_SECRET_KEY: "sk_test_placeholder", STRIPE_WEBHOOK_SECRET: "whsec_test_placeholder" },
    { PAYMENT_PROVIDER: "stripe", PAYMENT_ENV: "live", STRIPE_SECRET_KEY: "sk_live_placeholder", STRIPE_WEBHOOK_SECRET: "whsec_live_placeholder" },
    { PAYMENT_PROVIDER: "stripe", PAYMENTS_ENABLED: "true", PAYMENT_WEBHOOK_SECRET: "configured-test-secret" },
    { PAYMENT_PROVIDER: "custom", PSP_API_KEY: "configured-test-key", PSP_WEBHOOK_SECRET: "configured-test-secret" }
  ];
  for (const env of configurations) {
    assert.equal(paymentsConfigured(env), false, JSON.stringify(Object.keys(env)));
  }
});
