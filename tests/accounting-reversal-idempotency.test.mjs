import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { handleAccountingRoute } from "../src/accounting-api.js";

function fixture() {
  const sqlite = new DatabaseSync(":memory:");
  let lineReadMode = "ok";
  let batchMode = "ok";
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
    CREATE UNIQUE INDEX test_accounting_tenant_idempotency
      ON accounting_journals(tenant_id,idempotency_key);
    CREATE UNIQUE INDEX test_accounting_single_reversal
      ON accounting_journals(reversal_of_journal_id)
      WHERE reversal_of_journal_id IS NOT NULL;
    INSERT INTO accounting_entities VALUES
      ('entity-a','tenant-a','Entity A','FR','EUR','ACTIVE',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);
    INSERT INTO accounting_accounts
      (id,tenant_id,entity_id,account_code,account_name,account_type,normal_balance,is_active)
      VALUES
      ('cash','tenant-a','entity-a','512','Bank','ASSET','DEBIT',1),
      ('capital','tenant-a','entity-a','101','Capital','EQUITY','CREDIT',1);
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
          const results = sqlite.prepare(sql).all(...params);
          if (sql.includes("FROM accounting_journal_lines") && lineReadMode === "unsuccessful") {
            return { success: false, results };
          }
          if (sql.includes("FROM accounting_journal_lines") && lineReadMode === "malformed_amount") {
            return { success: true, results: results.map((row, index) =>
              index === 0 ? { ...row, amount_cents: String(row.amount_cents) } : row
            ) };
          }
          if (sql.includes("FROM accounting_journal_lines") && lineReadMode === "wrong_journal") {
            return { success: true, results: results.map((row, index) =>
              index === 0 ? { ...row, journal_id: "another-journal" } : row
            ) };
          }
          return { success: true, results };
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
      if (batchMode === "unsuccessful_without_commit") {
        return [{ success: false, meta: { changes: 0 } }];
      }
      sqlite.exec("BEGIN");
      try {
        const results = statements.map(statement => {
          const result = sqlite.prepare(statement.sql).run(...statement.__params || []);
          return { success: true, meta: { changes: Number(result.changes) } };
        });
        sqlite.exec("COMMIT");
        if (batchMode === "committed_unconfirmed") {
          return [{ success: false, meta: { changes: 0 } }];
        }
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
  return { DB, sqlite, setLineReadMode(mode) { lineReadMode = mode; }, setBatchMode(mode) { batchMode = mode; } };
}

async function createJournal(DB, payload) {
  return handleAccountingRoute(
    new Request("https://api.example.test/api/accounting/journals", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    }),
    { DB },
    { user: { id: "finance-user" }, tenant: { id: "tenant-a", role: "OWNER" } }
  );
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

function createPayload(idempotencyKey) {
  return {
    entity_id: "entity-a", idempotency_key: idempotencyKey, journal_date: "2026-02-01",
    currency: "EUR", source_type: "MANUAL", source_id: "source-" + idempotencyKey,
    description: "New journal",
    lines: [
      { account_id: "cash", side: "DEBIT", amount_cents: 500, description: "Debit" },
      { account_id: "capital", side: "CREDIT", amount_cents: 500, description: "Credit" }
    ]
  };
}

test("journal creation does not acknowledge an unsuccessful D1 batch result", async () => {
  const { DB, sqlite, setBatchMode } = fixture();
  try {
    setBatchMode("unsuccessful_without_commit");
    const response = await createJournal(DB, createPayload("create-batch-failure"));
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "ACCOUNTING_JOURNAL_CREATE_UNCONFIRMED");
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM accounting_journals WHERE idempotency_key='create-batch-failure'").get().n, 0);
  } finally {
    sqlite.close();
  }
});

test("journal creation reconciles an unconfirmed batch only after exact persisted header and lines match", async () => {
  const { DB, sqlite, setBatchMode } = fixture();
  try {
    setBatchMode("committed_unconfirmed");
    const response = await createJournal(DB, createPayload("create-batch-ambiguous"));
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.idempotent_replay, true);
    assert.equal(body.journal.status, "DRAFT");
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM accounting_journals WHERE idempotency_key='create-batch-ambiguous'").get().n, 1);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM accounting_journal_lines WHERE journal_id=(SELECT id FROM accounting_journals WHERE idempotency_key='create-batch-ambiguous')").get().n, 2);
  } finally {
    sqlite.close();
  }
});

test("journal creation fails closed when the batch succeeds but line readback is unavailable", async () => {
  const { DB, sqlite, setLineReadMode } = fixture();
  try {
    setLineReadMode("unsuccessful");
    const payload = createPayload("create-readback-unavailable");
    const response = await createJournal(DB, payload);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "ACCOUNTING_DRAFT_REPLAY_VALIDATION_UNAVAILABLE");
    setLineReadMode("ok");
    const replay = await createJournal(DB, payload);
    assert.equal(replay.status, 200);
    assert.equal((await replay.json()).idempotent_replay, true);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM accounting_journals WHERE idempotency_key='create-readback-unavailable'").get().n, 1);
  } finally {
    sqlite.close();
  }
});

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

test("concurrent retries with the same key converge on one reversal draft", async () => {
  const { DB, sqlite } = fixture();
  try {
    const payload = { reason: "Concurrent correction", idempotency_key: "reverse-key-concurrent" };
    const responses = await Promise.all([reverse(DB, payload), reverse(DB, payload)]);
    const bodies = await Promise.all(responses.map(response => response.json()));
    assert.deepEqual(responses.map(response => response.status).sort(), [200, 201]);
    assert.equal(bodies[0].reversal_journal_id, bodies[1].reversal_journal_id);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM accounting_journals WHERE reversal_of_journal_id='original-1'").get().n, 1);
  } finally {
    sqlite.close();
  }
});

test("concurrent different reversal keys cannot create two intents for one posted journal", async () => {
  const { DB, sqlite } = fixture();
  try {
    const responses = await Promise.all([
      reverse(DB, { reason: "First correction", idempotency_key: "reverse-key-a" }),
      reverse(DB, { reason: "Second correction", idempotency_key: "reverse-key-b" })
    ]);
    assert.deepEqual(responses.map(response => response.status).sort(), [201, 409]);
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


test("reversal creation does not acknowledge an unsuccessful D1 batch result", async () => {
  const { DB, sqlite, setBatchMode } = fixture();
  try {
    setBatchMode("unsuccessful_without_commit");
    const response = await reverse(DB, { reason: "Unconfirmed batch", idempotency_key: "reverse-batch-failure" });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "REVERSAL_DRAFT_CREATE_UNCONFIRMED");
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM accounting_journals WHERE reversal_of_journal_id='original-1'").get().n, 0);
  } finally {
    sqlite.close();
  }
});

test("reversal creation reconciles an unconfirmed batch after a committed exact write", async () => {
  const { DB, sqlite, setBatchMode } = fixture();
  try {
    setBatchMode("committed_unconfirmed");
    const response = await reverse(DB, { reason: "Ambiguous batch result", idempotency_key: "reverse-batch-ambiguous" });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.idempotent_replay, true);
    assert.equal(body.status, "DRAFT");
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM accounting_journals WHERE reversal_of_journal_id='original-1'").get().n, 1);
  } finally {
    sqlite.close();
  }
});

test("reversal creation fails closed when D1 reports an unsuccessful line read with rows", async () => {
  const { DB, sqlite, setLineReadMode } = fixture();
  try {
    setLineReadMode("unsuccessful");
    const response = await reverse(DB, { reason: "Unavailable source read", idempotency_key: "reverse-read-failure" });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "ORIGINAL_JOURNAL_LINES_UNAVAILABLE");
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM accounting_journals WHERE reversal_of_journal_id='original-1'").get().n, 0);
  } finally {
    sqlite.close();
  }
});

test("idempotent reversal replay fails closed when D1 reports unsuccessful line reads with partial rows", async () => {
  const { DB, sqlite, setLineReadMode } = fixture();
  try {
    const payload = { reason: "Replay read outage", idempotency_key: "reverse-replay-read-failure" };
    const first = await reverse(DB, payload);
    assert.equal(first.status, 201);
    setLineReadMode("unsuccessful");
    const replay = await reverse(DB, payload);
    assert.equal(replay.status, 503);
    assert.equal((await replay.json()).error, "REVERSAL_REPLAY_VALIDATION_UNAVAILABLE");
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM accounting_journals WHERE reversal_of_journal_id='original-1'").get().n, 1);
  } finally {
    sqlite.close();
  }
});

test("idempotent reversal replay rejects numeric strings and mismatched journal line identities", async () => {
  for (const mode of ["malformed_amount", "wrong_journal"]) {
    const { DB, sqlite, setLineReadMode } = fixture();
    try {
      const payload = { reason: "Malformed replay rows", idempotency_key: "reverse-replay-malformed-" + mode };
      const first = await reverse(DB, payload);
      assert.equal(first.status, 201);
      setLineReadMode(mode);
      const replay = await reverse(DB, payload);
      assert.equal(replay.status, 503);
      assert.equal((await replay.json()).error, "REVERSAL_REPLAY_VALIDATION_UNAVAILABLE");
      assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM accounting_journals WHERE reversal_of_journal_id='original-1'").get().n, 1);
    } finally {
      sqlite.close();
    }
  }
});
