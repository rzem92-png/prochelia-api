import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import worker from "../src/index.js";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("all payment endpoints fail closed before global rate limiter and route dispatch", () => {
  const marker = "handle = async function(request,env){";
  const start = source.indexOf(marker);
  assert.ok(start >= 0, "outer production safety handler must exist");
  const wrapper = source.slice(start);
  const paymentGate = wrapper.indexOf("preflightPath === '/api/payments'");
  const rateLimit = wrapper.indexOf("const rate=await productionRateLimit(request,env)");
  const routeDispatch = wrapper.indexOf("__procheliaProductionSafetyHandle(request,env)");
  assert.ok(paymentGate >= 0, "payment hard-stop must exist");
  assert.ok(rateLimit > paymentGate, "payment hard-stop must precede rate-limit D1 writes");
  assert.ok(routeDispatch > paymentGate, "payment hard-stop must precede dormant route dispatch");
  const gate = wrapper.slice(paymentGate, rateLimit);
  assert.match(gate, /PAYMENT_PROVIDER_NOT_CONFIGURED/);
  assert.match(gate, /payments_enabled:false/);
  assert.match(gate, /write_enabled:false/);
  assert.match(gate, /\},503\)/);
});

test("payment hard-stop covers root and nested payment routes", () => {
  const marker = "preflightPath === '/api/payments'";
  const index = source.indexOf(marker);
  assert.ok(index >= 0);
  const gate = source.slice(index, index + 700);
  assert.match(gate, /preflightPath\.startsWith\('\/api\/payments\/'\)/);
});

test("payout authentication preflight is reachable before the global payment hard-stop", () => {
  const marker = "handle = async function(request,env){";
  const start = source.indexOf(marker);
  assert.ok(start >= 0, "outer production safety handler must exist");
  const wrapper = source.slice(start);
  const payoutPreflight = wrapper.indexOf("preflightPath === '/api/payments/payout'");
  const paymentGate = wrapper.indexOf("preflightPath === '/api/payments'");
  const auth = wrapper.indexOf("await getSessionUser(request,env)", payoutPreflight);
  const role = wrapper.indexOf("requireRole(payoutAuth,['intervenant'])", auth);
  const rateLimit = wrapper.indexOf("const rate=await productionRateLimit(request,env)");
  assert.ok(payoutPreflight >= 0, "payout preflight must exist");
  assert.ok(auth > payoutPreflight, "payout must authenticate before global rejection");
  assert.ok(role > auth, "payout role must be checked before global rejection");
  assert.ok(paymentGate > role, "payout preflight must be reachable before the general payment gate");
  assert.ok(rateLimit > paymentGate, "all payment paths must still stop before rate-limit D1 writes");
});

test("runtime: payment root and nested GET routes fail closed without D1", async () => {
  for (const path of [
    "/api/payments",
    "/api/payments/status",
    "/api/payments/refunds/example"
  ]) {
    const response = await worker.fetch(new Request("https://worker.test" + path), {});
    assert.equal(response.status, 503, path + " must remain unavailable");
    assert.equal(response.headers.get("cache-control"), null);
    const body = await response.json();
    assert.equal(body.error, "PAYMENT_PROVIDER_NOT_CONFIGURED");
    assert.equal(body.payments_enabled, false);
    assert.equal(body.write_enabled, false);
  }
});
