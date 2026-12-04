import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { handleAccountingRoute } from "../src/accounting-api.js";

function fixture({ debit = 1000, credit = 1000, lineEntity = "entity-a", currency = "EUR", baseCurrency = "EUR", mutateBeforePostingUpdate = false, mutateEntityCurrencyBeforePostingUpdate = false } = {}) {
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
      ('entity-a','tenant-a','Entity A','FR','${baseCurrency}','ACTIVE',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);
    INSERT INTO accounting_accounts VALUES
      ('cash','tenant-a','entity-a','512','Bank','ASSET','DEBIT',1,CURRENT_TIMESTAMP),
      ('capital','tenant-a','entity-a','101','Capital','EQUITY','CREDIT',1,CURRENT_TIMESTAMP);
    INSERT INTO accounting_journals(id,tenant_id,entity_id,journal_code,journal_date,currency,source_type,source_id,idempotency_key,status,created_by)
      VALUES ('journal-a','tenant-a','entity-a','MANUAL','2026-01-10','EUR','MANUAL','source-a','key-a','DRAFT','creator-a');
  `);
  const insertLine = sqlite.prepare(
    "INSERT INTO accounting_journal_lines(id,tenant_id,entity_id,journal_id,account_id,line_number,side,amount_cents,currency) VALUES(?,?,?,?,?,?,?,?,?)"
  );
  insertLine.run("line-1","tenant-a",lineEntity,"journal-a","cash",1,"DEBIT",debit,currency);
  insertLine.run("line-2","tenant-a","entity-a","journal-a","capital",2,"CREDIT",credit,currency);
  const DB = {
    prepare(sql) {
      let params = [];
      return {
        bind(...values) { params = values; return this; },
        all() { return { success: true, results: sqlite.prepare(sql).all(...params) }; },
        first() { return sqlite.prepare(sql).get(...params) ?? null; },
        run() {
          if (sql.includes("UPDATE accounting_journals AS j")) {
            if (mutateBeforePostingUpdate) {
              sqlite.prepare("UPDATE accounting_journal_lines SET amount_cents=? WHERE id=?").run(900, "line-2");
            }
            if (mutateEntityCurrencyBeforePostingUpdate) {
              sqlite.prepare("UPDATE accounting_entities SET base_currency='USD' WHERE id=?").run("entity-a");
            }
          }
          const result = sqlite.prepare(sql).run(...params);
          return { success: true, meta: { changes: Number(result.changes) } };
        }
      };
    },
    batch() { throw new Error("not used"); }
  };
  return { DB, sqlite };
}

async function post(DB) {
  return handleAccountingRoute(
    new Request("https://api.example.test/api/accounting/journals/journal-a/post", { method: "POST" }),
    { DB },
    { user: { id: "approver-b" }, tenant: { id: "tenant-a", role: "OWNER" } }
  );
}

test("posting rejects an imbalanced persisted draft and leaves it DRAFT", async () => {
  const { DB, sqlite } = fixture({ debit: 1000, credit: 900 });
  try {
    const response = await post(DB);
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error, "JOURNAL_NOT_BALANCED_AT_POSTING");
    assert.equal(sqlite.prepare("SELECT status FROM accounting_journals WHERE id='journal-a'").get().status, "DRAFT");
  } finally { sqlite.close(); }
});

test("posting rejects lines whose entity scope differs from the journal", async () => {
  const { DB, sqlite } = fixture({ lineEntity: "entity-other" });
  try {
    const response = await post(DB);
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error, "JOURNAL_POSTING_LINES_INVALID");
    assert.equal(sqlite.prepare("SELECT status FROM accounting_journals WHERE id='journal-a'").get().status, "DRAFT");
  } finally { sqlite.close(); }
});

test("posting rejects an entity whose base currency already differs from the journal", async () => {
  const { DB, sqlite } = fixture({ baseCurrency: "USD" });
  try {
    const response = await post(DB);
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error, "JOURNAL_CURRENCY_REQUIRES_APPROVED_FX_MODULE");
    assert.equal(sqlite.prepare("SELECT status FROM accounting_journals WHERE id='journal-a'").get().status, "DRAFT");
  } finally { sqlite.close(); }
});

test("posting accepts a balanced persisted draft only after independent approval", async () => {
  const { DB, sqlite } = fixture();
  try {
    const response = await post(DB);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).status, "POSTED");
    const journal = sqlite.prepare("SELECT status,posted_by FROM accounting_journals WHERE id='journal-a'").get();
    assert.equal(journal.status, "POSTED");
    assert.equal(journal.posted_by, "approver-b");
  } finally { sqlite.close(); }
});

test("posting atomically rechecks ledger integrity if persisted lines change after preflight", async () => {
  const { DB, sqlite } = fixture({ mutateBeforePostingUpdate: true });
  try {
    const response = await post(DB);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "JOURNAL_POSTING_NOT_CONFIRMED");
    const journal = sqlite.prepare("SELECT status,posted_by FROM accounting_journals WHERE id='journal-a'").get();
    assert.equal(journal.status, "DRAFT");
    assert.equal(journal.posted_by, null);
  } finally { sqlite.close(); }
});

test("posting atomically rejects entity base-currency drift after preflight", async () => {
  const { DB, sqlite } = fixture({ mutateEntityCurrencyBeforePostingUpdate: true });
  try {
    const response = await post(DB);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "JOURNAL_POSTING_NOT_CONFIRMED");
    const journal = sqlite.prepare("SELECT status,posted_by FROM accounting_journals WHERE id='journal-a'").get();
    assert.equal(journal.status, "DRAFT");
    assert.equal(journal.posted_by, null);
    assert.equal(sqlite.prepare("SELECT base_currency FROM accounting_entities WHERE id='entity-a'").get().base_currency, "USD");
  } finally { sqlite.close(); }
});

test("tenant membership roles map BILLING to draft writes and VIEWER to reads, but never posting", async () => {
  const { DB, sqlite } = fixture();
  try {
    const viewerRead = await handleAccountingRoute(
      new Request("https://api.example.test/api/accounting/entities"),
      { DB },
      { user: { id: "viewer-a" }, tenant: { id: "tenant-a", role: "VIEWER" } }
    );
    assert.equal(viewerRead.status, 200);

    const billingCreate = await handleAccountingRoute(
      new Request("https://api.example.test/api/accounting/accounts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          entity_id: "entity-a",
          idempotency_key: "billing-account-1",
          account_code: "601",
          account_name: "Supplies",
          account_type: "EXPENSE",
          normal_balance: "DEBIT"
        })
      }),
      { DB },
      { user: { id: "billing-a" }, tenant: { id: "tenant-a", role: "BILLING" } }
    );
    assert.equal(billingCreate.status, 201);

    const billingPost = await handleAccountingRoute(
      new Request("https://api.example.test/api/accounting/journals/journal-a/post", { method: "POST" }),
      { DB },
      { user: { id: "billing-a" }, tenant: { id: "tenant-a", role: "BILLING" } }
    );
    assert.equal(billingPost.status, 403);

    for (const role of ["MEMBER", "FINANCE", "READ_ONLY"]) {
      const deniedRead = await handleAccountingRoute(
        new Request("https://api.example.test/api/accounting/entities"),
        { DB },
        { user: { id: "unsupported-" + role.toLowerCase() }, tenant: { id: "tenant-a", role } }
      );
      assert.equal(deniedRead.status, 403, role + " must not be accepted as an accounting read role");
    }
  } finally {
    sqlite.close();
  }
});
