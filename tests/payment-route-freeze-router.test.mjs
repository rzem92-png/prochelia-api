import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const expected = {
  ok: false,
  error: "PAYMENT_ROUTES_DISABLED",
  reason: "PSP_E2E_NOT_VERIFIED",
  write_enabled: false
};

test("outermost Worker boundary blocks every payment route before D1 or middleware", async () => {
  let dbCalls = 0;
  const env = {
    DB: {
      prepare() {
        dbCalls += 1;
        throw new Error("D1 must not be touched by the payment freeze");
      }
    }
  };

  const cases = [
    ["GET", "/api/payments"],
    ["POST", "/api/payments"],
    ["OPTIONS", "/api/payments/checkout"],
    ["DELETE", "/api/payments/refunds/ref_123"],
    ["PATCH", "/api/payments/transfers/tr_123"],
    ["POST", "/api/payments/webhook/stripe?event=payment_intent.succeeded"]
  ];

  for (const [method, path] of cases) {
    const response = await worker.fetch(new Request("https://api.example.test" + path, { method }), env);
    assert.equal(response.status, 503, `${method} ${path} must fail closed`);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const body = await response.json();
    assert.deepEqual(
      { ok: body.ok, error: body.error, reason: body.reason, write_enabled: body.write_enabled },
      expected
    );
  }

  assert.equal(dbCalls, 0, "payment requests must be rejected before D1, rate limiting, or any route handler");
});

test("payment route freeze is independent of Origin and database binding", async () => {
  for (const headers of [
    {},
    { origin: "https://attacker.example" },
    { origin: "https://prochelia.pages.dev" }
  ]) {
    const response = await worker.fetch(
      new Request("https://api.example.test/api/payments/checkout", {
        method: "POST",
        headers,
        body: "{}"
      }),
      {}
    );
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.error, "PAYMENT_ROUTES_DISABLED");
    assert.equal(body.reason, "PSP_E2E_NOT_VERIFIED");
    assert.equal(body.write_enabled, false);
  }
});
