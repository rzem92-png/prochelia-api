import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { handleAccountingRoute, validateAccountPayload, validateJournalPayload } from "../src/accounting-api.js";

test("journal validator accepts balanced integer-cent entries and rejects imbalanced entries", () => {
  const balanced = {
    entity_id: "entity-a", idempotency_key: "journal-validation-1",
    journal_date: "2026-11-22", currency: "EUR", source_type: "MANUAL",
    source_id: "manual-1", description: "Opening cash",
    lines: [
      { account_id: "cash", side: "DEBIT", amount_cents: 10000 },
      { account_id: "capital", side: "CREDIT", amount_cents: 10000 }
    ]
  };
  const accepted = validateJournalPayload(balanced);
  assert.equal(accepted.ok, true);
  assert.equal(accepted.value.debit, 10000);
  assert.equal(accepted.value.credit, 10000);
  const rejected = validateJournalPayload({
    ...balanced,
    lines: [
      { account_id: "cash", side: "DEBIT", amount_cents: 10001 },
      { account_id: "capital", side: "CREDIT", amount_cents: 10000 }
    ]
  });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.error, "JOURNAL_NOT_BALANCED");
});

test("journal validator rejects float amounts, invalid dates, missing idempotency and excessive lines", () => {
  const balanced = {
    entity_id: "entity-a", idempotency_key: "journal-validation-2",
    journal_date: "2026-11-22", currency: "EUR", source_type: "MANUAL",
    source_id: "manual-2",
    lines: [
      { account_id: "cash", side: "DEBIT", amount_cents: 100 },
      { account_id: "capital", side: "CREDIT", amount_cents: 100 }
    ]
  };
  assert.equal(validateJournalPayload({
    ...balanced,
    lines: [
      { account_id: "cash", side: "DEBIT", amount_cents: 1.5 },
      { account_id: "capital", side: "CREDIT", amount_cents: 1.5 }
    ]
  }).error, "JOURNAL_LINE_INVALID");
  assert.equal(validateJournalPayload({ ...balanced, journal_date: "2026-02-30" }).error, "JOURNAL_DATE_INVALID");
  assert.equal(validateJournalPayload({ ...balanced, idempotency_key: "" }).error, "IDEMPOTENCY_KEY_REQUIRED");
  assert.equal(validateJournalPayload({ ...balanced, lines: Array(101).fill(balanced.lines[0]) }).error, "JOURNAL_LINES_INVALID");
});

test("account validator accepts only supported account types and normal balances", () => {
  const valid = {
    entity_id: "entity-a", idempotency_key: "account-validation-1",
    account_code: "512000", account_name: "Bank",
    account_type: "ASSET", normal_balance: "DEBIT"
  };
  assert.equal(validateAccountPayload(valid).ok, true);
  assert.equal(validateAccountPayload({ ...valid, account_type: "MAGIC" }).error, "ACCOUNT_TYPE_INVALID");
  assert.equal(validateAccountPayload({ ...valid, normal_balance: "SIDEWAYS" }).error, "NORMAL_BALANCE_INVALID");
});

function fixture({ failAllIncludes = null, malformedAllIncludes = null, throwAllIncludes = null } = {}) {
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
    INSERT INTO accounting_journals
      (id,tenant_id,entity_id,journal_code,journal_date,currency,source_type,source_id,
       idempotency_key,description,status,created_by)
      VALUES ('journal-existing','tenant-a','entity-a','MANUAL','2026-01-10','EUR','MANUAL',
              'source-1','key-1','Header','DRAFT','creator-a');
    INSERT INTO accounting_journal_lines
      (id,tenant_id,entity_id,journal_id,account_id,line_number,side,amount_cents,currency,description)
      VALUES
      ('line-1','tenant-a','entity-a','journal-existing','cash',1,'DEBIT',1000,'EUR','Old line'),
      ('line-2','tenant-a','entity-a','journal-existing','capital',2,'CREDIT',1000,'EUR','Capital line');
  `);

  const DB = {
    prepare(sql) {
      let params = [];
      return {
        bind(...values) { params = values; return this; },
        all() {
          if (throwAllIncludes && sql.includes(throwAllIncludes)) throw new Error("sensitive database driver detail");
          if (failAllIncludes && sql.includes(failAllIncludes)) return { success: false, results: [] };
          if (malformedAllIncludes && sql.includes(malformedAllIncludes)) {
            return { success: true, results: [{ id: 7, entity_id: null, status: "UNKNOWN" }] };
          }
          return { success: true, results: sqlite.prepare(sql).all(...params) };
        },
        first() { return sqlite.prepare(sql).get(...params) ?? null; },
        run() {
          const result = sqlite.prepare(sql).run(...params);
          return { success: true, meta: { changes: Number(result.changes) } };
        }
      };
    },
    batch() { throw new Error("not used by read-integrity tests"); }
  };
  return { DB, sqlite };
}

function auth(role = "VIEWER") {
  return { user: { id: "reader-a" }, tenant: { id: "tenant-a", role } };
}

async function get(DB, path) {
  return handleAccountingRoute(new Request("https://api.example.test" + path), { DB }, auth());
}

test("schema readiness rejects unsuccessful D1 table-list results even when rows are present", async () => {
  const { DB, sqlite } = fixture();
  const originalPrepare = DB.prepare.bind(DB);
  DB.prepare = sql => {
    if (sql.includes("sqlite_master")) {
      return { bind() { return this; }, all() {
        return { success: false, results: [
          { name: "accounting_entities" }, { name: "accounting_accounts" },
          { name: "accounting_journals" }, { name: "accounting_journal_lines" }
        ] };
      }};
    }
    return originalPrepare(sql);
  };
  try {
    const response = await get(DB, "/api/accounting/entities");
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "ACCOUNTING_SCHEMA_UNAVAILABLE");
  } finally { sqlite.close(); }
});

test("entity listing fails closed on unsuccessful or malformed D1 rows", async () => {
  for (const options of [
    { failAllIncludes: "FROM accounting_entities WHERE tenant_id" },
    { malformedAllIncludes: "FROM accounting_entities WHERE tenant_id" }
  ]) {
    const { DB, sqlite } = fixture(options);
    try {
      const response = await get(DB, "/api/accounting/entities");
      assert.equal(response.status, 503);
      assert.equal((await response.json()).error, "ACCOUNTING_ENTITIES_UNAVAILABLE");
    } finally { sqlite.close(); }
  }
});

test("account listing fails closed on unsuccessful D1 results", async () => {
  const { DB, sqlite } = fixture({ failAllIncludes: "FROM accounting_accounts WHERE tenant_id" });
  try {
    const response = await get(DB, "/api/accounting/accounts?entity_id=entity-a");
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "ACCOUNTING_ACCOUNTS_UNAVAILABLE");
  } finally { sqlite.close(); }
});

test("journal listing fails closed on unsuccessful D1 results", async () => {
  const { DB, sqlite } = fixture({ failAllIncludes: "FROM accounting_journals WHERE tenant_id" });
  try {
    const response = await get(DB, "/api/accounting/journals?entity_id=entity-a");
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "ACCOUNTING_JOURNALS_UNAVAILABLE");
  } finally { sqlite.close(); }
});

test("journal detail fails closed when line reads fail", async () => {
  const { DB, sqlite } = fixture({ failAllIncludes: "FROM accounting_journal_lines WHERE journal_id" });
  try {
    const response = await get(DB, "/api/accounting/journals/journal-existing");
    assert.equal(response.status, 503);
    const body = await response.text();
    assert.equal(body.includes("sensitive database driver detail"), false);
    assert.equal(body.includes("ACCOUNTING_UNAVAILABLE"), true);
  } finally { sqlite.close(); }
});

test("journal creation returns retryable 503 when account preflight cannot be read", async () => {
  const { DB, sqlite } = fixture({ failAllIncludes: "SELECT id,is_active FROM accounting_accounts" });
  try {
    const response = await handleAccountingRoute(
      new Request("https://api.example.test/api/accounting/journals", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          entity_id: "entity-a", idempotency_key: "new-key", journal_date: "2026-01-11",
          currency: "EUR", source_type: "MANUAL", source_id: "new-source",
          lines: [
            { account_id: "cash", side: "DEBIT", amount_cents: 500, description: "New debit" },
            { account_id: "capital", side: "CREDIT", amount_cents: 500, description: "New credit" }
          ]
        })
      }),
      { DB },
      auth("BILLING")
    );
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "ACCOUNT_LOOKUP_UNAVAILABLE");
  } finally { sqlite.close(); }
});

test("journal idempotency compares line descriptions instead of silently replaying a changed payload", async () => {
  const { DB, sqlite } = fixture();
  try {
    const response = await handleAccountingRoute(
      new Request("https://api.example.test/api/accounting/journals", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          entity_id: "entity-a", idempotency_key: "key-1", journal_date: "2026-01-10",
          currency: "EUR", source_type: "MANUAL", source_id: "source-1", description: "Header",
          lines: [
            { account_id: "cash", side: "DEBIT", amount_cents: 1000, description: "Changed line" },
            { account_id: "capital", side: "CREDIT", amount_cents: 1000, description: "Capital line" }
          ]
        })
      }),
      { DB },
      auth("BILLING")
    );
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error, "IDEMPOTENCY_KEY_REUSED");
  } finally { sqlite.close(); }
});


test("account creation treats a thrown persisted readback as ambiguous rather than conflict", async () => {
  const { DB, sqlite } = fixture();
  try {
    const originalPrepare = DB.prepare.bind(DB);
    DB.prepare = sql => {
      const statement = originalPrepare(sql);
      if (sql.includes("FROM accounting_accounts WHERE id=? AND tenant_id=? AND entity_id=?")) {
        statement.first = () => { throw new Error("private driver detail"); };
      }
      return statement;
    };
    const response = await handleAccountingRoute(
      new Request("https://api.example.test/api/accounting/accounts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          entity_id: "entity-a", idempotency_key: "account-readback-throws",
          account_code: "603", account_name: "Transport",
          account_type: "EXPENSE", normal_balance: "DEBIT"
        })
      }),
      { DB },
      { user: { id: "billing-a" }, tenant: { id: "tenant-a", role: "BILLING" } }
    );
    assert.equal(response.status, 503);
    const responseText = await response.text();
    assert.equal(JSON.parse(responseText).error, "ACCOUNTING_ACCOUNT_CREATE_UNCONFIRMED");
    assert.equal(responseText.includes("private driver detail"), false);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM accounting_accounts WHERE account_code='603'").get().n, 1);
  } finally { sqlite.close(); }
});

test("account creation refuses success when tenant-scoped persisted readback is missing", async () => {
  const { DB, sqlite } = fixture();
  try {
    const originalPrepare = DB.prepare.bind(DB);
    DB.prepare = sql => {
      const statement = originalPrepare(sql);
      if (sql.includes("FROM accounting_accounts WHERE id=? AND tenant_id=? AND entity_id=?")) {
        statement.first = () => null;
      }
      return statement;
    };
    const response = await handleAccountingRoute(
      new Request("https://api.example.test/api/accounting/accounts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          entity_id: "entity-a", idempotency_key: "account-readback-missing",
          account_code: "602", account_name: "Freight",
          account_type: "EXPENSE", normal_balance: "DEBIT"
        })
      }),
      { DB },
      { user: { id: "billing-a" }, tenant: { id: "tenant-a", role: "BILLING" } }
    );
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "ACCOUNTING_ACCOUNT_CREATE_READBACK_UNAVAILABLE");
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM accounting_accounts WHERE account_code='602'").get().n, 1);
  } finally { sqlite.close(); }
});

test("closed accounting entities remain valid catalogue rows rather than malformed D1 results", async () => {
  const { DB, sqlite } = fixture();
  try {
    sqlite.prepare("UPDATE accounting_entities SET status='CLOSED' WHERE id='entity-a'").run();
    const response = await get(DB, "/api/accounting/entities");
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.entities.length, 1);
    assert.equal(body.entities[0].status, "CLOSED");
  } finally { sqlite.close(); }
});

test("journal detail omits internal tenant, entity and journal binding columns from line payloads", async () => {
  const { DB, sqlite } = fixture();
  try {
    const response = await get(DB, "/api/accounting/journals/journal-existing");
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.lines.length, 2);
    for (const line of body.lines) {
      assert.equal(Object.hasOwn(line, "tenant_id"), false);
      assert.equal(Object.hasOwn(line, "entity_id"), false);
      assert.equal(Object.hasOwn(line, "journal_id"), false);
    }
  } finally { sqlite.close(); }
});


test("journal detail rejects incomplete or non-contiguous persisted line sets", async () => {
  for (const mutate of [
    db => db.prepare("DELETE FROM accounting_journal_lines WHERE id='line-2'").run(),
    db => db.prepare("UPDATE accounting_journal_lines SET line_number=3 WHERE id='line-2'").run()
  ]) {
    const { DB, sqlite } = fixture();
    try {
      mutate(sqlite);
      const response = await get(DB, "/api/accounting/journals/journal-existing");
      assert.equal(response.status, 503);
      assert.equal((await response.json()).error, "ACCOUNTING_UNAVAILABLE");
    } finally { sqlite.close(); }
  }
});


test("journal detail omits tenant IDs, source references and idempotency tokens", async () => {
  const { DB, sqlite } = fixture();
  try {
    const response = await get(DB, "/api/accounting/journals/journal-existing");
    assert.equal(response.status, 200);
    const body = await response.json();
    for (const field of ["tenant_id", "source_id", "idempotency_key"]) {
      assert.equal(Object.hasOwn(body.journal, field), false);
    }
  } finally { sqlite.close(); }
});

test("journal list omits tenant IDs, source references and idempotency tokens", async () => {
  const { DB, sqlite } = fixture();
  try {
    const response = await get(DB, "/api/accounting/journals?entity_id=entity-a");
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.journals.length, 1);
    for (const field of ["tenant_id", "source_id", "idempotency_key"]) {
      assert.equal(Object.hasOwn(body.journals[0], field), false);
    }
  } finally { sqlite.close(); }
});


function trialBalanceRows(overrides = {}) {
  return [
    { account_id: "cash", account_code: "512", account_name: "Bank", account_type: "ASSET",
      normal_balance: "DEBIT", debit_cents: 100, credit_cents: 0, ...overrides.cash },
    { account_id: "capital", account_code: "101", account_name: "Capital", account_type: "EQUITY",
      normal_balance: "CREDIT", debit_cents: 0, credit_cents: 100, ...overrides.capital }
  ];
}

function withTrialBalanceRows(DB, rows) {
  const originalPrepare = DB.prepare.bind(DB);
  DB.prepare = sql => {
    if (sql.includes("FROM accounting_accounts a")) {
      return { bind() { return this; }, all() { return { success: true, results: rows }; } };
    }
    return originalPrepare(sql);
  };
}

test("trial balance rejects numeric strings and duplicate account rows", async () => {
  for (const rows of [
    trialBalanceRows({ cash: { debit_cents: "100" } }),
    [trialBalanceRows()[0], { ...trialBalanceRows()[1], account_id: "cash" }]
  ]) {
    const { DB, sqlite } = fixture();
    try {
      withTrialBalanceRows(DB, rows);
      const response = await get(DB, "/api/accounting/trial-balance?entity_id=entity-a");
      assert.equal(response.status, 503);
      assert.equal((await response.json()).error, "ACCOUNTING_TRIAL_BALANCE_UNAVAILABLE");
    } finally { sqlite.close(); }
  }
});

test("trial balance fails closed when posted ledger totals do not balance", async () => {
  const { DB, sqlite } = fixture();
  try {
    withTrialBalanceRows(DB, trialBalanceRows({ capital: { credit_cents: 99 } }));
    const response = await get(DB, "/api/accounting/trial-balance?entity_id=entity-a");
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "ACCOUNTING_TRIAL_BALANCE_INTEGRITY_FAILED");
  } finally { sqlite.close(); }
});

test("trial balance rejects aggregate totals outside the safe integer range", async () => {
  const { DB, sqlite } = fixture();
  try {
    const max = Number.MAX_SAFE_INTEGER;
    const rows = [
      { account_id: "debit-a", account_code: "1", account_name: "Debit A", account_type: "ASSET",
        normal_balance: "DEBIT", debit_cents: max, credit_cents: 0 },
      { account_id: "debit-b", account_code: "2", account_name: "Debit B", account_type: "ASSET",
        normal_balance: "DEBIT", debit_cents: max, credit_cents: 0 },
      { account_id: "credit-a", account_code: "3", account_name: "Credit A", account_type: "EQUITY",
        normal_balance: "CREDIT", debit_cents: 0, credit_cents: max },
      { account_id: "credit-b", account_code: "4", account_name: "Credit B", account_type: "EQUITY",
        normal_balance: "CREDIT", debit_cents: 0, credit_cents: max }
    ];
    withTrialBalanceRows(DB, rows);
    const response = await get(DB, "/api/accounting/trial-balance?entity_id=entity-a");
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "ACCOUNTING_TRIAL_BALANCE_UNAVAILABLE");
  } finally { sqlite.close(); }
});


function entityCreateRequest(idempotencyKey) {
  return new Request("https://api.example.test/api/accounting/entities", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      legal_name: "New Entity",
      country_code: "FR",
      base_currency: "EUR",
      idempotency_key: idempotencyKey
    })
  });
}

test("entity creation requires every persisted identity field and active status to match before 201", async () => {
  const mismatches = [
    ["id", "other-entity"],
    ["tenant_id", "other-tenant"],
    ["legal_name", "Different Entity"],
    ["country_code", "US"],
    ["base_currency", "USD"],
    ["status", "SUSPENDED"]
  ];
  for (const [field, value] of mismatches) {
    const { DB, sqlite } = fixture();
    try {
      const originalPrepare = DB.prepare.bind(DB);
      let entityReads = 0;
      DB.prepare = sql => {
        const statement = originalPrepare(sql);
        if (sql.includes("FROM accounting_entities WHERE id=? AND tenant_id=? LIMIT 1")) {
          const originalFirst = statement.first.bind(statement);
          statement.first = () => {
            entityReads += 1;
            const row = originalFirst();
            return entityReads === 2 && row ? { ...row, [field]: value } : row;
          };
        }
        return statement;
      };
      const response = await handleAccountingRoute(
        entityCreateRequest("entity-readback-" + field),
        { DB },
        auth("OWNER")
      );
      assert.equal(response.status, 503, field);
      assert.equal((await response.json()).error, "ACCOUNTING_ENTITY_CREATE_READBACK_UNAVAILABLE", field);
      assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM accounting_entities WHERE legal_name='New Entity'").get().n, 1, field);
    } finally { sqlite.close(); }
  }
});

test("entity creation reports ambiguous readback as retryable 503 and reconciles same-key retry", async () => {
  const { DB, sqlite } = fixture();
  try {
    const originalPrepare = DB.prepare.bind(DB);
    let entityReads = 0;
    DB.prepare = sql => {
      const statement = originalPrepare(sql);
      if (sql.includes("FROM accounting_entities WHERE id=? AND tenant_id=? LIMIT 1")) {
        const originalFirst = statement.first.bind(statement);
        statement.first = () => {
          entityReads += 1;
          if (entityReads === 2) throw new Error("private entity readback detail");
          return originalFirst();
        };
      }
      return statement;
    };
    const first = await handleAccountingRoute(
      entityCreateRequest("entity-readback-ambiguous"),
      { DB },
      auth("OWNER")
    );
    assert.equal(first.status, 503);
    const firstText = await first.text();
    assert.equal(JSON.parse(firstText).error, "ACCOUNTING_ENTITY_CREATE_UNCONFIRMED");
    assert.equal(firstText.includes("private entity readback detail"), false);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM accounting_entities WHERE legal_name='New Entity'").get().n, 1);

    const retry = await handleAccountingRoute(
      entityCreateRequest("entity-readback-ambiguous"),
      { DB },
      auth("OWNER")
    );
    assert.equal(retry.status, 200);
    const retryBody = await retry.json();
    assert.equal(retryBody.idempotent_replay, true);
    assert.equal(retryBody.entity.legal_name, "New Entity");
    assert.equal(Object.hasOwn(retryBody.entity, "tenant_id"), false);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM accounting_entities WHERE legal_name='New Entity'").get().n, 1);
  } finally { sqlite.close(); }
});


test("entity creation returns only the public projection and same-key replay does not expose tenant binding", async () => {
  const { DB, sqlite } = fixture();
  try {
    const first = await handleAccountingRoute(
      entityCreateRequest("entity-public-projection"),
      { DB },
      auth("OWNER")
    );
    assert.equal(first.status, 201);
    const firstBody = await first.json();
    assert.equal(firstBody.entity.legal_name, "New Entity");
    assert.equal(firstBody.entity.base_currency, "EUR");
    assert.equal(Object.hasOwn(firstBody.entity, "tenant_id"), false);

    const replay = await handleAccountingRoute(
      entityCreateRequest("entity-public-projection"),
      { DB },
      auth("OWNER")
    );
    assert.equal(replay.status, 200);
    const replayBody = await replay.json();
    assert.equal(replayBody.idempotent_replay, true);
    assert.equal(Object.hasOwn(replayBody.entity, "tenant_id"), false);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM accounting_entities WHERE legal_name='New Entity'").get().n, 1);
  } finally { sqlite.close(); }
});
