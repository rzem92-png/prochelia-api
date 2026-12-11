import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const paymentPaths = [
  ["/api/payments/status", "GET"],
  ["/api/payments/payout", "POST"],
  ["/api/payments/webhook", "POST"],
  ["/api/payments/mission/create", "POST"],
  ["/api/payments/mission/finalize", "POST"],
  ["/api/payments/onboard", "POST"],
  ["/api/payments/dispute", "POST"],
];

for (const [path, method] of paymentPaths) {
  test(`financial route ${method} ${path} is explicitly disabled without touching D1`, async () => {
    const response = await worker.fetch(new Request(`https://api.example.test${path}`, {
      method,
      headers: method === "POST" ? { "content-type": "application/json" } : {},
      body: method === "POST" ? "{}" : undefined,
    }), {});

    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const payload = await response.json();
    assert.equal(payload.ok, false);
    assert.equal(payload.error, "PAYMENTS_DISABLED");
    assert.equal(payload.payments_configured, false);
    assert.equal(payload.write_enabled, false);
  });
}
