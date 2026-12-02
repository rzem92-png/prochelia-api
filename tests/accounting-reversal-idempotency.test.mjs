import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { handleAccountingRoute } from "../src/accounting-api.js";

function fixture() {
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
    INSERT INTO accounting_journals
      (id,tenant_id,entity_id,journal_code,journal_date,currency,source_type,source_id,
       idempotency_key,description,status,created_by,posted_by,posted_at)
      VALUES ('original-1','tenant-a','entity-a','MANUAL','2026-01-10','EUR','MANUAL',
              'source-1','original-key',NULL,'POSTED','creator-a','approver-b',CURRENT_TIMESTAMP);
    INSERT INTO accounting_journal_lines
      (id,tenant_id,entity_id,journal_id,account_id,line_number,side,amount_cents,currency)
      VALUES
      ('line-1','tenant-a','entity-a','original-1','cash',1,'DEBIT',1250,'EUR'),
      ('line-2','tenant-a','entity-a','original-1','capital',2,'CREDIT',1250,'EUR');
  `);

  const DB = {
    prepare(sql) {
      let params = [];
      return {
        sql,
        bind(...values) { params = values; return this; },
        all() {
          return { success: true, results: sqlite.prepare(sql).all(...params) };
        },
        first() {
          return sqlite.prepare(sql).get(...params) ?? null;
        },
        run() {
          const result = sqlite.prepare(sql).run(...params);
          return { success: true, meta: { changes: Number(result.changes) } };
        }
      };
    },
    batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = statements.map(statement => {
          const result = sqlite.prepare(statement.sql).run(...statement.__params || []);
          return { success: true, meta: { changes: Number(result.changes) } };
        });
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    }
  };

  // Preserve the parameters captured by D1-style bind() for batch execution.
  const prepare = DB.prepare.bind(DB);
  DB.prepare = sql => {
    const statement = prepare(sql);
    const bind = statement.bind.bind(statement);
    statement.bind = (...values) => {
      statement.__params = values;
      bind(...values);
      return statement;
    };
    return statement;
  };
  return { DB, sqlite };
}

async function reverse(DB, payload) {
  return handleAccountingRoute(
    new Request("https://api.example.test/api/accounting/journals/original-1/reverse", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    }),
    { DB },
    { user: { id: "finance-user" }, tenant: { id: "tenant-a", role: "OWNER" } }
  );
}

test("repeating the same accounting reversal request returns the original draft", async () => {
  const { DB, sqlite } = fixture();
  try {
    const payload = { reason: "Correction of duplicate charge", idempotency_key: "reverse-key-1" };
    const first = await reverse(DB, payload);
    assert.equal(first.status, 201);
    const firstBody = await first.json();
    assert.equal(firstBody.status, "DRAFT");

    const replay = await reverse(DB, payload);
    assert.equal(replay.status, 200);
    const replayBody = await replay.json();
    assert.equal(replayBody.idempotent_replay, true);
    assert.equal(replayBody.reversal_journal_id, firstBody.reversal_journal_id);
    assert.equal(replayBody.status, "DRAFT");
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM accounting_journals WHERE reversal_of_journal_id='original-1'").get().n, 1);
  } finally {
    sqlite.close();
  }
});

test("reusing a reversal idempotency key with a different reason is rejected", async () => {
  const { DB, sqlite } = fixture();
  try {
    const first = await reverse(DB, { reason: "Original reason", idempotency_key: "reverse-key-2" });
    assert.equal(first.status, 201);
    const replay = await reverse(DB, { reason: "Changed reason", idempotency_key: "reverse-key-2" });
    assert.equal(replay.status, 409);
    assert.equal((await replay.json()).error, "IDEMPOTENCY_KEY_REUSED");
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM accounting_journals WHERE reversal_of_journal_id='original-1'").get().n, 1);
  } finally {
    sqlite.close();
  }
});
