import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../migrations/0004_atomic_wallet_ledger.sql", import.meta.url), "utf8");
const webhook = await readFile(new URL("../migrations/0006_payment_webhook_idempotency.sql", import.meta.url), "utf8");

function normalize(sql) {
  return sql.toLowerCase().replace(/\\s+/g, " ").trim();
}
function extractTrigger(sql, name) {
  const re = new RegExp("create\\s+trigger\\s+(?:if\\s+not\\s+exists\\s+)?"+name+"\\b[\\s\\S]*?\\bbegin\\b[\\s\\S]*?\\bend\\s*;", "i");
  return sql.match(re)?.[0] ?? "";
}
function extractIndex(sql, name) {
  const re = new RegExp("create\\s+(?:unique\\s+)?index\\s+(?:if\\s+not\\s+exists\\s+)?"+name+"\\b[\\s\\S]*?;", "i");
  return sql.match(re)?.[0] ?? "";
}
function assertContains(definition, required) {
  const normalized = normalize(definition);
  return required.every(fragment => normalized.includes(normalize(fragment)));
}

const triggerContracts = {
  trg_payment_wallet_ledger_require_wallet: [
    "before insert on payment_wallet_ledger",
    "not exists",
    "where user_id=new.user_id and currency=new.currency",
    "raise(abort,'payment_wallet_not_found_or_currency_mismatch')"
  ],
  trg_payment_wallet_ledger_guard_balances: [
    "before insert on payment_wallet_ledger",
    "payment_wallet_integer_overflow",
    "typeof(",
    "payment_wallet_negative_protected_balance",
    "pending_delta_cents",
    "reserved_delta_cents",
    "paid_delta_cents"
  ],
  trg_payment_wallet_ledger_apply: [
    "after insert on payment_wallet_ledger",
    "update wallets set",
    "available_cents=available_cents+new.available_delta_cents",
    "pending_cents=pending_cents+new.pending_delta_cents",
    "reserved_cents=reserved_cents+new.reserved_delta_cents",
    "paid_cents=paid_cents+new.paid_delta_cents",
    "where user_id=new.user_id"
  ],
  trg_payment_wallet_ledger_no_update: [
    "before update on payment_wallet_ledger",
    "payment_wallet_ledger_immutable"
  ],
  trg_payment_wallet_ledger_no_delete: [
    "before delete on payment_wallet_ledger",
    "payment_wallet_ledger_immutable"
  ]
};

const indexContracts = {
  idx_webhook_settlement_transaction_once: [
    "create unique index",
    "on payment_webhook_settlements(transaction_id,settlement_type)",
    "where transaction_id is not null"
  ],
  idx_webhook_settlement_payout_once: [
    "create unique index",
    "on payment_webhook_settlements(payout_id,settlement_type)",
    "where payout_id is not null"
  ],
  idx_payment_webhook_claims_status_lease: [
    "on payment_webhook_claims(status,lease_expires_at)"
  ],
  idx_webhook_settlements_unapplied: [
    "on payment_webhook_settlements(applied,created_at)"
  ]
};

function validateContract(triggerSql, indexSql) {
  const failures = [];
  for (const [name, fragments] of Object.entries(triggerContracts)) {
    const definition = extractTrigger(triggerSql, name);
    if (!definition || !assertContains(definition, fragments)) failures.push("trigger:"+name);
  }
  for (const [name, fragments] of Object.entries(indexContracts)) {
    const definition = extractIndex(indexSql, name);
    if (!definition || !assertContains(definition, fragments)) failures.push("index:"+name);
  }
  return failures;
}

test("payment ledger trigger and settlement-index SQL definitions satisfy semantic contracts", () => {
  assert.deepEqual(validateContract(migration, webhook), []);
});

test("contract validator rejects same-named but weakened SQL objects", () => {
  const weakenedTrigger = migration.replace(
    /CREATE TRIGGER IF NOT EXISTS trg_payment_wallet_ledger_no_delete[\\s\\S]*?END;/i,
    "CREATE TRIGGER IF NOT EXISTS trg_payment_wallet_ledger_no_delete BEFORE DELETE ON payment_wallet_ledger BEGIN SELECT 1; END;"
  );
  const weakenedIndex = webhook.replace(
    /CREATE UNIQUE INDEX IF NOT EXISTS idx_webhook_settlement_transaction_once[\\s\\S]*?;/i,
    "CREATE INDEX IF NOT EXISTS idx_webhook_settlement_transaction_once ON payment_webhook_settlements(transaction_id,settlement_type);"
  );
  const failures = validateContract(weakenedTrigger, weakenedIndex);
  assert.ok(failures.includes("trigger:trg_payment_wallet_ledger_no_delete"));
  assert.ok(failures.includes("index:idx_webhook_settlement_transaction_once"));
});

test("contract validator rejects missing objects and weakened balance guard", () => {
  const missingTrigger = migration.replace(
    /CREATE TRIGGER IF NOT EXISTS trg_payment_wallet_ledger_apply[\\s\\S]*?END;/i,
    ""
  );
  const weakenedGuard = migration.replace(
    /CREATE TRIGGER IF NOT EXISTS trg_payment_wallet_ledger_guard_balances[\\s\\S]*?END;/i,
    "CREATE TRIGGER IF NOT EXISTS trg_payment_wallet_ledger_guard_balances BEFORE INSERT ON payment_wallet_ledger BEGIN SELECT 1; END;"
  );
  assert.ok(validateContract(missingTrigger, webhook).includes("trigger:trg_payment_wallet_ledger_apply"));
  assert.ok(validateContract(weakenedGuard, webhook).includes("trigger:trg_payment_wallet_ledger_guard_balances"));
});
