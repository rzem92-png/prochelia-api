import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("new payout requests fail closed before any funds reservation when PSP is disabled", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const start = source.indexOf("async function payoutRequest(request, env) {");
  const end = source.indexOf("\nfunction constantTimeStringEqual", start);
  assert.notEqual(start, -1, "payoutRequest handler must exist");
  assert.notEqual(end, -1, "payoutRequest handler boundary must exist");
  const handler = source.slice(start, end);

  const replayRead = handler.indexOf("if (existing)");
  const providerGuard = handler.indexOf("if (!paymentsConfigured(env))");
  const accountRead = handler.indexOf("SELECT * FROM payment_accounts");
  const reservation = handler.indexOf("reservePayoutAtomically(env");

  assert.ok(replayRead >= 0, "same-owner idempotent replay remains available");
  assert.ok(providerGuard > replayRead, "provider guard follows safe idempotent replay");
  assert.ok(accountRead > providerGuard, "provider guard precedes payout account lookup");
  assert.ok(reservation > providerGuard, "provider guard precedes atomic funds reservation");
  assert.match(handler.slice(providerGuard, accountRead), /PAYMENT_PROVIDER_NOT_CONFIGURED/);
  assert.match(handler.slice(providerGuard, accountRead), /write_enabled:false/);
});
