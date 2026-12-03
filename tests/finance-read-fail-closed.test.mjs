import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("finance dashboard reads all payment, ledger and payout sources without swallowing database errors", () => {
  const start = source.indexOf("async function financeRowsForUser(env, user) {");
  const end = source.indexOf("\nfunction financeSummaryFromRows", start);
  assert.notEqual(start, -1, "financeRowsForUser must exist");
  assert.notEqual(end, -1, "financeRowsForUser must have a stable boundary");
  const body = source.slice(start, end);
  assert.match(body, /await env\.DB\.prepare\([\s\S]*?FROM payment_transactions/);
  assert.match(body, /await ledgerQuery\.all\(\)/);
  assert.match(body, /await payoutQuery\.all\(\)/);
  assert.doesNotMatch(body, /catch\s*\(/, "database read errors must propagate instead of becoming zero totals");
});

test("finance role scopes remain explicit for global and user-owned records", () => {
  const start = source.indexOf("async function financeRowsForUser(env, user) {");
  const end = source.indexOf("\nfunction financeSummaryFromRows", start);
  const body = source.slice(start, end);
  assert.match(body, /\['GERANTE','ADMIN','FINANCE'\]\.includes\(role\)/);
  assert.match(body, /intervenant_id=\?/);
  assert.match(body, /client_id=\?/);
  assert.match(body, /WHERE user_id=\?/);
});
