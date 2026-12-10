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


test("payment status is fail-closed and cannot create schema or wallet rows while payments are disabled", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const start = source.indexOf("async function paymentStatus(request, env) {");
  const end = source.indexOf("\nasync function createMissionPayment", start);
  const handler = source.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.ok(handler.indexOf("paymentsConfigured(env)") < handler.indexOf("ensurePaymentSchema(env)"));
  assert.match(handler, /PAYMENT_ADAPTER_NOT_IMPLEMENTED/);
  assert.match(handler, /write_enabled:false/);
});

test("opening a payment dispute is fail-closed before schema access while payments are disabled", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const start = source.indexOf("async function openPaymentDispute(request, env) {");
  const end = source.indexOf("\n", source.indexOf("\n}", start) + 2);
  const handler = source.slice(start, end > start ? end : undefined);
  assert.ok(start >= 0);
  assert.ok(handler.indexOf("paymentsConfigured(env)") < handler.indexOf("ensurePaymentSchema(env)"));
  assert.match(handler, /PAYMENT_ADAPTER_NOT_IMPLEMENTED/);
  assert.match(handler, /write_enabled:false/);
});
