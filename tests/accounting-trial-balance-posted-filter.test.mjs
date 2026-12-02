import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { handleAccountingRoute } from "../src/accounting-api.js";

function makeDb() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`
    CREATE TABLE accounting_entities (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, legal_name TEXT NOT NULL,
      country_code TEXT NOT NULL, base_currency TEXT NOT NULL, status TEXT NOT NULL,
      created_at TEXT, updated_at TEXT
    );
    CREATE TABLE accounting_accounts (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, entity_id TEXT NOT NULL,
      account_code TEXT NOT NULL, account_name TEXT NOT NULL, account_type TEXT NOT NULL,
      normal_balance TEXT NOT NULL, is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT
    );
    CREATE TABLE accounting_journals (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, entity_id TEXT NOT NULL,
      journal_code TEXT NOT NULL, journal_date TEXT NOT NULL, currency TEXT NOT NULL,
      source_type TEXT NOT NULL, source_id TEXT NOT NULL, idempotency_key TEXT NOT NULL,
      description TEXT, status TEXT NOT NULL, created_by TEXT NOT NULL,
      created_at TEXT, posted_by TEXT, posted_at TEXT, reversal_of_journal_id TEXT
    );
    CREATE TABLE accounting_journal_lines (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, entity_id TEXT NOT NULL,
      journal_id TEXT NOT NULL, account_id TEXT NOT NULL, line_number INTEGER NOT NULL,
      side TEXT NOT NULL, amount_cents INTEGER NOT NULL, currency TEXT NOT NULL, description TEXT
    );
    INSERT INTO accounting_entities VALUES
      ('entity-a','tenant-a','Entity A','FR','EUR','ACTIVE',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);
    INSERT INTO accounting_accounts VALUES
      ('cash','tenant-a','entity-a','512','Bank','ASSET','DEBIT',1,CURRENT_TIMESTAMP),
      ('capital','tenant-a','entity-a','101','Capital','EQUITY','CREDIT',1,CURRENT_TIMESTAMP);
    INSERT INTO accounting_journals(id,tenant_id,entity_id,journal_code,journal_date,currency,source_type,source_id,idempotency_key,status,created_by)
      VALUES
      ('posted-in-range','tenant-a','entity-a','MANUAL','2026-01-10','EUR','MANUAL','s1','k1','POSTED','user-a'),
      ('draft-in-range','tenant-a','entity-a','MANUAL','2026-01-11','EUR','MANUAL','s2','k2','DRAFT','user-a'),
      ('posted-after-date','tenant-a','entity-a','MANUAL','2026-02-10','EUR','MANUAL','s3','k3','POSTED','user-a');
    INSERT INTO accounting_journal_lines VALUES
      ('l1','tenant-a','entity-a','posted-in-range','cash',1,'DEBIT',1000,'EUR',NULL),
      ('l2','tenant-a','entity-a','posted-in-range','capital',2,'CREDIT',1000,'EUR',NULL),
      ('l3','tenant-a','entity-a','draft-in-range','cash',1,'DEBIT',500,'EUR',NULL),
      ('l4','tenant-a','entity-a','draft-in-range','capital',2,'CREDIT',500,'EUR',NULL),
      ('l5','tenant-a','entity-a','posted-after-date','cash',1,'DEBIT',300,'EUR',NULL),
      ('l6','tenant-a','entity-a','posted-after-date','capital',2,'CREDIT',300,'EUR',NULL);
  `);
  const DB = {
    prepare(sql) {
      let params = [];
      return {
        bind(...values) { params = values; return this; },
        all() { return { success: true, results: sqlite.prepare(sql).all(...params) }; },
        first() { return sqlite.prepare(sql).get(...params) ?? null; },
        run() { const result = sqlite.prepare(sql).run(...params); return { success: true, meta: { changes: Number(result.changes) } }; }
      };
    },
    batch() { throw new Error("not used by read-only trial balance test"); }
  };
  return { DB, sqlite };
}

test("trial balance includes only POSTED journals on or before the requested date", async () => {
  const { DB, sqlite } = makeDb();
  try {
    const response = await handleAccountingRoute(
      new Request("https://api.example.test/api/accounting/trial-balance?entity_id=entity-a&as_of=2026-01-31"),
      { DB },
      { user: { id: "reader-a" }, tenant: { id: "tenant-a", role: "READ_ONLY" } }
    );
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.totals.debit_cents, 1000);
    assert.equal(result.totals.credit_cents, 1000);
    assert.equal(result.totals.balanced, true);
    assert.equal(result.accounts.find(row => row.account_id === "cash").debit_cents, 1000);
    assert.equal(result.accounts.find(row => row.account_id === "capital").credit_cents, 1000);
  } finally {
    sqlite.close();
  }
});
