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


test("legacy finance, commercial and recruitment routes fail closed until tenant ownership is implemented", async () => {
  const cases = [
    ["GET", "/api/finance/export"],
    ["POST", "/api/finance/entry"],
    ["POST", "/api/finance/problem"],
    ["POST", "/api/finance/problem/resolve"],
    ["POST", "/api/finance/forecast"],
    ["POST", "/api/copilot/commercial/prospect"],
    ["POST", "/api/copilot/commercial/prospect-sheet"],
    ["POST", "/api/copilot/commercial/playbook"],
    ["POST", "/api/copilot/recruitment/candidate"],
    ["POST", "/api/copilot/recruitment/sheet"],
    ["GET", "/api/copilot/growth-dashboard"]
  ];
  for (const [method, path] of cases) {
    const response = await worker.fetch(new Request(`https://belybuz.test${path}`, {
      method,
      headers: {
        "x-belybuz-organization-id": "org-test-a",
        ...(method === "POST" ? { "content-type": "application/json" } : {})
      },
      body: method === "POST" ? "{}" : undefined
    }), {});
    assert.equal(response.status, 503, `${method} ${path} must fail closed; got ${response.status}`);
    const payload = await response.json();
    assert.equal(payload.error, "TENANT_DATA_SCOPE_UNAVAILABLE");
    assert.equal(payload.write_enabled, false);
  }
});
