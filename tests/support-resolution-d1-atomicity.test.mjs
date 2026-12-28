import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";

// Exercises the same three-statement D1.batch contract against SQLite itself.
// This is an integration test for SQLite transaction semantics, not a deployed
// Cloudflare D1/Workers runtime test.
class SQLiteD1Statement {
  constructor(database, sql) { this.database = database; this.sql = sql; this.values = []; }
  bind(...values) { this.values = values; return this; }
  run() {
    const result = this.database.prepare(this.sql).run(...this.values);
    return { success: true, meta: { changes: Number(result.changes) } };
  }
  first() { return this.database.prepare(this.sql).get(...this.values) ?? null; }
}
class SQLiteD1 {
  constructor(database) { this.database = database; }
  prepare(sql) { return new SQLiteD1Statement(this.database, sql); }
  async batch(statements) {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const results = statements.map(statement => statement.run());
      this.database.exec("COMMIT");
      return results;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }
}

function createDb() {
  const database = new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys=ON");
  database.exec(`
    CREATE TABLE organizations (id TEXT PRIMARY KEY);
    CREATE TABLE support_cases (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES organizations(id),
      status TEXT NOT NULL, resolution TEXT, resolved_at TEXT, requires_manager INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE support_case_events (
      id TEXT PRIMARY KEY, case_id TEXT NOT NULL, tenant_id TEXT NOT NULL REFERENCES organizations(id),
      actor_role TEXT, actor_id TEXT, event_type TEXT NOT NULL, details_json TEXT
    );
    CREATE TABLE activity_journal (
      id TEXT PRIMARY KEY, actor_type TEXT NOT NULL, actor_id TEXT, action TEXT NOT NULL,
      entity_type TEXT, entity_id TEXT, result TEXT, metadata_json TEXT NOT NULL DEFAULT '{}',
      tenant_id TEXT NOT NULL REFERENCES organizations(id)
    );
    INSERT INTO organizations(id) VALUES ('org-a');
    INSERT INTO support_cases(id, tenant_id, status) VALUES ('case-a', 'org-a', 'OPEN');
  `);
  return database;
}

async function resolveWithBatch(DB) {
  const id = "case-a", tenantId = "org-a", actorId = "manager-a";
  const resolution = "Décision de test validée";
  const resolvedAt = new Date().toISOString() + "-" + randomUUID();
  const eventId = randomUUID(), journalId = randomUUID();
  const statements = [
    DB.prepare(`UPDATE support_cases SET status='RESOLVED',resolution=?,resolved_at=?,requires_manager=0
      WHERE id=? AND tenant_id=? AND status=?`).bind(resolution, resolvedAt, id, tenantId, "OPEN"),
    DB.prepare(`INSERT INTO support_case_events(id,case_id,tenant_id,actor_role,actor_id,event_type,details_json)
      SELECT ?,?,?,?,?,?,? WHERE EXISTS (
        SELECT 1 FROM support_cases WHERE id=? AND tenant_id=? AND status='RESOLVED' AND resolved_at=?
      )`).bind(eventId, id, tenantId, "OWNER", actorId, "MANAGER_RESOLVED", JSON.stringify({ resolution }), id, tenantId, resolvedAt),
    DB.prepare(`INSERT INTO activity_journal(id,actor_type,actor_id,action,entity_type,entity_id,result,metadata_json,tenant_id)
      SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (
        SELECT 1 FROM support_cases WHERE id=? AND tenant_id=? AND status='RESOLVED' AND resolved_at=?
      )`).bind(journalId, "OWNER", actorId, "SUPPORT_CASE_MANAGER_RESOLVE", "support_cases", id, "RESOLVED", JSON.stringify({ resolution }), tenantId, id, tenantId, resolvedAt)
  ];
  return DB.batch(statements);
}

test("support resolution commits state and both audit records in one SQLite batch", async t => {
  const database = createDb(); t.after(() => database.close());
  const DB = new SQLiteD1(database);
  const results = await resolveWithBatch(DB);
  assert.deepEqual(results.map(result => result.meta.changes), [1, 1, 1]);
  assert.equal(database.prepare("SELECT status FROM support_cases WHERE id='case-a'").get().status, "RESOLVED");
  assert.equal(database.prepare("SELECT count(*) AS n FROM support_case_events").get().n, 1);
  assert.equal(database.prepare("SELECT count(*) AS n FROM activity_journal").get().n, 1);
});

for (const failingTable of ["support_case_events", "activity_journal"]) {
  test(`support resolution rolls back all writes when ${failingTable} insertion fails`, async t => {
    const database = createDb(); t.after(() => database.close());
    database.exec(`CREATE TRIGGER force_audit_failure BEFORE INSERT ON ${failingTable}
      BEGIN SELECT RAISE(ABORT, 'forced audit insert failure'); END;`);
    const DB = new SQLiteD1(database);
    await assert.rejects(() => resolveWithBatch(DB), /forced audit insert failure/);
    const row = database.prepare("SELECT status,resolution,resolved_at,requires_manager FROM support_cases WHERE id='case-a'").get();
    assert.equal(row.status, "OPEN");
    assert.equal(row.resolution, null);
    assert.equal(row.resolved_at, null);
    assert.equal(row.requires_manager, 1);
    assert.equal(database.prepare("SELECT count(*) AS n FROM support_case_events").get().n, 0);
    assert.equal(database.prepare("SELECT count(*) AS n FROM activity_journal").get().n, 0);
  });
}
