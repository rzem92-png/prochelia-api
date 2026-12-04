import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { handleAccountingRoute } from "../src/accounting-api.js";

function makeDb(options = {}) {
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
        all() {
          if (sql.includes("SELECT name FROM sqlite_master")) {
            if (Object.hasOwn(options, "schemaResult")) return options.schemaResult;
          }
          if (sql.includes("FROM accounting_entities") && sql.includes("ORDER BY legal_name,id")) {
            if (Object.hasOwn(options, "entityListResult")) return options.entityListResult;
          }
          if (sql.includes("FROM accounting_accounts WHERE tenant_id=? AND entity_id=?")) {
            if (Object.hasOwn(options, "accountListResult")) return options.accountListResult;
          }
          if (sql.includes("FROM accounting_journals WHERE tenant_id=? AND entity_id=?")) {
            if (Object.hasOwn(options, "journalListResult")) return options.journalListResult;
          }
          if (sql.includes("FROM accounting_accounts a") && sql.includes("LEFT JOIN accounting_journal_lines l")) {
            if (options.throwTrialBalance) throw new Error("sensitive database driver detail");
            if (Object.hasOwn(options, "trialBalanceResult")) return options.trialBalanceResult;
          }
          return { success: true, results: sqlite.prepare(sql).all(...params) };
        },
        first() { return sqlite.prepare(sql).get(...params) ?? null; },
        run() { const result = sqlite.prepare(sql).run(...params); return { success: true, meta: { changes: Number(result.changes) } }; }
      };
    },
    batch() { throw new Error("not used by read-only trial balance test"); }
  };
  return { DB, sqlite };
}


async function requestTrialBalance(DB) {
  return handleAccountingRoute(
    new Request("https://api.example.test/api/accounting/trial-balance?entity_id=entity-a&as_of=2026-01-31"),
    { DB },
    { user: { id: "reader-a" }, tenant: { id: "tenant-a", role: "BILLING" } }
  );
}

test("trial balance includes only POSTED journals on or before the requested date", async () => {
  const { DB, sqlite } = makeDb();
  try {
    const response = await handleAccountingRoute(
      new Request("https://api.example.test/api/accounting/trial-balance?entity_id=entity-a&as_of=2026-01-31"),
      { DB },
      { user: { id: "reader-a" }, tenant: { id: "tenant-a", role: "BILLING" } }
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

test("trial balance fails closed when D1 reports an unsuccessful result", async () => {
  const { DB, sqlite } = makeDb({ trialBalanceResult: { success: false, results: [] } });
  try {
    const response = await requestTrialBalance(DB);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { ok: false, error: "ACCOUNTING_TRIAL_BALANCE_UNAVAILABLE" });
  } finally {
    sqlite.close();
  }
});

test("trial balance fails closed when D1 returns malformed monetary fields", async () => {
  const { DB, sqlite } = makeDb({ trialBalanceResult: { success: true, results: [{
    account_id: "cash", account_code: "512", account_name: "Bank",
    account_type: "ASSET", normal_balance: "DEBIT",
    debit_cents: "1000", credit_cents: 0
  }] } });
  try {
    const response = await requestTrialBalance(DB);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { ok: false, error: "ACCOUNTING_TRIAL_BALANCE_UNAVAILABLE" });
  } finally {
    sqlite.close();
  }
});

test("trial balance hides D1 exceptions behind a generic retryable response", async () => {
  const { DB, sqlite } = makeDb({ throwTrialBalance: true });
  try {
    const response = await requestTrialBalance(DB);
    assert.equal(response.status, 503);
    const body = await response.text();
    assert.equal(body.includes("sensitive database driver detail"), false);
    assert.equal(body.includes("ACCOUNTING_TRIAL_BALANCE_UNAVAILABLE"), true);
  } finally {
    sqlite.close();
  }
});


async function requestAccountingPath(DB, path, role = "OWNER") {
  return handleAccountingRoute(
    new Request("https://api.example.test" + path),
    { DB },
    { user: { id: "reader-a" }, tenant: { id: "tenant-a", role } }
  );
}

test("schema readiness rejects an unsuccessful D1 result even if it contains apparent table rows", async () => {
  const { DB, sqlite } = makeDb({
    schemaResult: {
      success: false,
      results: [
        { name: "accounting_entities" },
        { name: "accounting_accounts" },
        { name: "accounting_journals" },
        { name: "accounting_journal_lines" }
      ]
    }
  });
  try {
    const response = await requestAccountingPath(DB, "/api/accounting/entities");
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "ACCOUNTING_SCHEMA_UNAVAILABLE");
  } finally {
    sqlite.close();
  }
});

test("entity listing does not turn a failed D1 result into an empty success", async () => {
  const { DB, sqlite } = makeDb({ entityListResult: { success: false, results: [] } });
  try {
    const response = await requestAccountingPath(DB, "/api/accounting/entities");
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "ACCOUNTING_ENTITIES_UNAVAILABLE");
  } finally {
    sqlite.close();
  }
});

test("account listing does not turn a failed D1 result into an empty success", async () => {
  const { DB, sqlite } = makeDb({ accountListResult: { success: false, results: [] } });
  try {
    const response = await requestAccountingPath(DB, "/api/accounting/accounts?entity_id=entity-a");
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "ACCOUNTING_ACCOUNTS_UNAVAILABLE");
  } finally {
    sqlite.close();
  }
});

test("journal listing does not turn a failed D1 result into an empty success", async () => {
  const { DB, sqlite } = makeDb({ journalListResult: { success: false, results: [] } });
  try {
    const response = await requestAccountingPath(DB, "/api/accounting/journals?entity_id=entity-a");
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "ACCOUNTING_JOURNALS_UNAVAILABLE");
  } finally {
    sqlite.close();
  }
});

test("accounting read roles are drawn from the tenant membership role vocabulary", async () => {
  const { DB, sqlite } = makeDb();
  try {
    for (const role of ["FINANCE", "READ_ONLY", "MEMBER"]) {
      const denied = await requestAccountingPath(DB, "/api/accounting/entities", role);
      assert.equal(denied.status, 403, role + " must not bypass the tenant membership role policy");
    }
    const billing = await requestAccountingPath(DB, "/api/accounting/entities", "BILLING");
    assert.equal(billing.status, 200);
    const viewer = await requestAccountingPath(DB, "/api/accounting/entities", "VIEWER");
    assert.equal(viewer.status, 200);
  } finally {
    sqlite.close();
  }
});


test("BILLING can create a draft account but cannot post a journal", async () => {
  const { DB, sqlite } = makeDb();
  try {
    const body = JSON.stringify({
      entity_id: "entity-a",
      idempotency_key: "billing-account-create",
      account_code: "999",
      account_name: "Suspense",
      account_type: "ASSET",
      normal_balance: "DEBIT"
    });
    const create = await handleAccountingRoute(
      new Request("https://api.example.test/api/accounting/accounts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body
      }),
      { DB },
      { user: { id: "billing-a" }, tenant: { id: "tenant-a", role: "BILLING" } }
    );
    assert.equal(create.status, 201);

    const post = await handleAccountingRoute(
      new Request("https://api.example.test/api/accounting/journals/journal-existing/post", { method: "POST" }),
      { DB },
      { user: { id: "billing-a" }, tenant: { id: "tenant-a", role: "BILLING" } }
    );
    assert.equal(post.status, 403);
  } finally {
    sqlite.close();
  }
});
