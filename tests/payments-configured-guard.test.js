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

test("payout request is rejected after authentication but before payment D1 access or reservation while PSP is disabled", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const start = source.indexOf("async function payoutRequest(request, env)");
  const end = source.indexOf("function constantTimeStringEqual", start);
  assert.notEqual(start, -1);
  assert.ok(end > start);
  const payoutRoute = source.slice(start, end);
  const auth = payoutRoute.indexOf("await getSessionUser(request, env)");
  const gate = payoutRoute.indexOf("if (!paymentsConfigured(env))");
  assert.ok(auth >= 0 && gate > auth, "authenticate before evaluating the PSP hard-stop");
  const afterGate = payoutRoute.slice(gate);
  assert.ok(afterGate.indexOf("await ensurePaymentSchema(env)") > 0, "PSP hard-stop must precede payment schema access");
  for (const marker of [
    "FROM payout_requests",
    "FROM payment_accounts",
    "FROM wallets",
    "reservePayoutAtomically("
  ]) {
    assert.ok(afterGate.indexOf(marker) > 0, `expected ${marker} to remain behind the PSP hard-stop`);
  }
  assert.match(afterGate.slice(0, afterGate.indexOf("await ensurePaymentSchema(env)")), /PAYMENT_PROVIDER_NOT_CONFIGURED/);
  assert.match(afterGate.slice(0, afterGate.indexOf("await ensurePaymentSchema(env)")), /write_enabled:false/);
});


test("outer payout preflight authenticates and blocks disabled PSP before global D1 rate-limit writes", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const wrapper = source.slice(source.lastIndexOf("handle = async function(request,env)"));
  const payoutPreflight = wrapper.indexOf("preflightPath === '/api/payments/payout'");
  const auth = wrapper.indexOf("await getSessionUser(request,env)", payoutPreflight);
  const gate = wrapper.indexOf("if (!paymentsConfigured(env))", auth);
  const rateLimit = wrapper.indexOf("const rate=await productionRateLimit(request,env)");
  assert.ok(payoutPreflight >= 0, "payout-specific preflight must exist");
  assert.ok(auth > payoutPreflight, "authenticate payout request before PSP decision");
  assert.ok(gate > auth, "PSP hard-stop must follow authentication");
  assert.ok(rateLimit > gate, "PSP hard-stop must run before global rate limiter D1 writes");
  assert.match(wrapper.slice(gate, rateLimit), /PAYMENT_PROVIDER_NOT_CONFIGURED/);
  assert.match(wrapper.slice(gate, rateLimit), /write_enabled:false/);
});
