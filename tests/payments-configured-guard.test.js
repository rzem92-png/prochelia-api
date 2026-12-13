import test from "node:test";
import assert from "node:assert/strict";
import worker, { paymentsConfigured } from "../src/index.js";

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


test("payment endpoints are not advertised or routed while PSP integration is absent", async () => {
  const infoResponse = await worker.fetch(new Request("https://belybuz.test/api/info"), {});
  assert.equal(infoResponse.status, 200);
  const info = await infoResponse.json();
  assert.equal(info.payments?.enabled, false);
  assert.equal(info.payments?.reason, "PSP_ADAPTER_NOT_IMPLEMENTED");
  assert.equal(info.writes?.payments, false);
  assert.equal(info.routes.some((route) => route.startsWith("/api/payments/")), false);

  for (const path of [
    "/api/payments/onboard",
    "/api/payments/status",
    "/api/payments/mission/create",
    "/api/payments/mission/finalize",
    "/api/payments/payout",
    "/api/payments/webhook",
    "/api/payments/dispute",
    "/api/payments/dispute/resolve"
  ]) {
    const response = await worker.fetch(new Request(`https://belybuz.test${path}`), {});
    assert.ok(response.status >= 400, `${path} must remain fail-closed; got ${response.status}`);
  }
});
