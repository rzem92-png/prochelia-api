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


test("API info does not advertise unimplemented payment handlers as live routes", async () => {
  const response = await worker.fetch(new Request("https://api.example.test/api/info"), {});
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.service, "BELYBUZ API");
  assert.equal(body.capabilities.payments, "NOT_IMPLEMENTED");
  assert.equal(body.capabilities.psp_adapter, "NOT_CONFIGURED");
  assert.equal(body.capabilities.financial_execution, false);
  assert.equal(body.capabilities.tenant_finance_workspace, "BLOCKED_PENDING_TENANT_SCOPE");
  assert.equal(body.capabilities.tenant_finance_reporting, "BLOCKED_PENDING_TENANT_SCOPE");
  assert.equal(body.capabilities.tenant_finance_forecasting, "BLOCKED_PENDING_TENANT_SCOPE");
  assert.equal(body.writes.payments, false);
  assert.equal(body.writes.finance_forecast, false);
  assert.equal(body.routes.some((route) => route.startsWith("/api/payments/")), false);
  assert.ok(body.planned_routes.includes("/api/payments/mission/create"));
});
