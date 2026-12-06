import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../migrations-preview-canonical/0024_payment_processor_schema.sql", import.meta.url), "utf8");
const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
const start = source.indexOf("async function ensurePaymentSchema(env)");
const end = source.indexOf("\nfunction moneyCents", start);
assert.ok(start >= 0 && end > start, "ensurePaymentSchema must remain discoverable");
const runtime = source.slice(start, end);

const tables = [
  "payment_accounts",
  "payment_transactions",
  "payout_requests",
  "payment_webhook_events",
  "payment_disputes",
  "payment_reconciliation",
  "payment_audit"
];

test("canonical payment migration covers every runtime-created processor table", () => {
  for (const table of tables) {
    assert.match(migration, new RegExp("CREATE TABLE IF NOT EXISTS\\s+" + table + "\\s*\\("), table);
    assert.match(runtime, new RegExp("CREATE TABLE IF NOT EXISTS\\s+" + table + "\\s*\\("), table);
  }
});

test("canonical payment migration preserves critical uniqueness and lookup indexes", () => {
  for (const index of [
    "idx_payment_tx_mission",
    "idx_payment_tx_intervenant",
    "idx_payout_user"
  ]) {
    assert.ok(migration.includes(index), "missing " + index);
  }
  assert.match(migration, /idempotency_key TEXT NOT NULL UNIQUE/);
  assert.match(migration, /UNIQUE\(provider, event_id\)/);
  assert.match(migration, /UNIQUE\(provider, external_id\)/);
});

test("wallet tables are not duplicated; they remain owned by canonical migration 0004", () => {
  assert.doesNotMatch(migration, /CREATE TABLE IF NOT EXISTS wallets\s*\(/);
  assert.doesNotMatch(migration, /CREATE TABLE IF NOT EXISTS payment_wallet_ledger\s*\(/);
});
