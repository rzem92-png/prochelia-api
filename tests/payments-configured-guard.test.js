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

test("payout request is rejected before D1 schema access while PSP is disabled", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const start = source.indexOf("async function payoutRequest(request, env)");
  const end = source.indexOf("function constantTimeStringEqual", start);
  assert.notEqual(start, -1);
  assert.ok(end > start);
  const payoutRoute = source.slice(start, end);
  const gate = payoutRoute.indexOf("if (!paymentsConfigured(env))");
  const schema = payoutRoute.indexOf("await ensurePaymentSchema(env)");
  assert.ok(gate >= 0, "PSP configuration hard-stop must exist");
  assert.ok(schema > gate, "PSP hard-stop must run before any D1 schema access");
  assert.match(payoutRoute.slice(gate, schema), /PAYMENT_PROVIDER_NOT_CONFIGURED/);
  assert.match(payoutRoute.slice(gate, schema), /write_enabled:false/);
});
