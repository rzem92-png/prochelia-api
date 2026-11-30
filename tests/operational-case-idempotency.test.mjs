import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import {
  normalizeOperationalCaseIdempotencyKey,
  buildOperationalCaseIdempotencyIdentity,
  reserveOperationalCaseIntake
} from "../src/operational-case-idempotency.js";

const actor = { id: "manager-7", role: "gerante" };
const input = { caseType: "retard_leger", impact: "LOW", clientId: "C-1", companyId: null, intervenantId: "I-1", missionId: "M-1", description: "Service delayed; needs review", context: { reason: "delay" } };
const scope = { client_id: "C-1", company_id: null, intervenant_id: "I-1", mission_id: "M-1" };
function record(candidateId) {
  return { id: candidateId, case_type: input.caseType, source: "API", phase: "TEST", priority: 10, status: "OPEN", auto_mode: "MANAGER_APPROVAL", client_id: scope.client_id, company_id: null, intervenant_id: scope.intervenant_id, mission_id: scope.mission_id, impact_level: input.impact, description: input.description, context_json: JSON.stringify(input.context), proposed_solution_json: JSON.stringify(recommendation), requires_manager: 1 };
}
const recommendation = { action: "ANALYZE_AND_PROPOSE", confidence: 0.82, mode: "MANAGER_APPROVAL", solution: { automatic: false, steps: ["review"] } };

class SqliteD1 {
  constructor() {
    this.db = new DatabaseSync(":memory:");
    this.db.exec("CREATE TABLE idempotency_records(id TEXT PRIMARY KEY,scope TEXT NOT NULL,idem_key TEXT NOT NULL,request_hash TEXT,response_json TEXT,status_code INTEGER,created_at TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(scope,idem_key)); CREATE TABLE operational_cases(id TEXT PRIMARY KEY,case_type TEXT,source TEXT,phase TEXT,priority INTEGER,status TEXT,auto_mode TEXT,client_id TEXT,company_id TEXT,intervenant_id TEXT,mission_id TEXT,impact_level TEXT,description TEXT,context_json TEXT,proposed_solution_json TEXT,requires_manager INTEGER); CREATE TABLE copilot_log(id TEXT PRIMARY KEY,case_id TEXT,action_type TEXT,recommendation TEXT,confidence REAL,mode TEXT); CREATE TABLE activity_journal(id TEXT PRIMARY KEY,actor_type TEXT,actor_id TEXT,action TEXT,entity_type TEXT,entity_id TEXT,result TEXT,metadata_json TEXT);");
    this.tail = Promise.resolve();
  }
  prepare(sql) {
    const db = this.db;
    return { bind(...params) { return { run() { return db.prepare(sql).run(...params); }, first() { return db.prepare(sql).get(...params) || null; } }; } };
  }
  batch(statements) {
    const task = this.tail.then(() => {
      this.db.exec("BEGIN IMMEDIATE");
      try {
        const results = statements.map(statement => statement.run());
        this.db.exec("COMMIT");
        return results;
      } catch (error) {
        this.db.exec("ROLLBACK");
        throw error;
      }
    });
    this.tail = task.catch(() => {});
    return task;
  }
  count(table) { return this.db.prepare("SELECT COUNT(*) AS n FROM " + table).get().n; }
  close() { this.db.close(); }
}

test("accepts only UUID v4 idempotency keys", () => {
  const key = randomUUID();
  assert.equal(normalizeOperationalCaseIdempotencyKey(key.toUpperCase()), key.toLowerCase());
  assert.equal(normalizeOperationalCaseIdempotencyKey("not-a-key"), null);
  assert.equal(normalizeOperationalCaseIdempotencyKey(null), null);
});

test("request identity is stable and binds the actor, normalized payload and scope", async () => {
  const key = randomUUID();
  const first = await buildOperationalCaseIdempotencyIdentity(actor, key, input, scope);
  const reordered = await buildOperationalCaseIdempotencyIdentity(actor, key, { context: input.context, missionId: input.missionId, intervenantId: input.intervenantId, companyId: input.companyId, clientId: input.clientId, description: input.description, impact: input.impact, caseType: input.caseType }, scope);
  const changed = await buildOperationalCaseIdempotencyIdentity(actor, key, { ...input, description: "Different request" }, scope);
  const otherScope = await buildOperationalCaseIdempotencyIdentity(actor, key, input, { ...scope, mission_id: "M-2" });
  assert.equal(first.requestHash, reordered.requestHash);
  assert.equal(first.keyHash, reordered.keyHash);
  assert.notEqual(first.requestHash, changed.requestHash);
  assert.notEqual(first.requestHash, otherScope.requestHash);
  assert.notEqual(first.scope, (await buildOperationalCaseIdempotencyIdentity({ id: "manager-8", role: "gerante" }, key, input, scope)).scope);
  assert.equal(await buildOperationalCaseIdempotencyIdentity({ id: "client-7", role: "client" }, key, input, scope), null);
});

test("concurrent retries create one case, one copilot record and one audit row", async () => {
  const db = new SqliteD1(), key = randomUUID(), identity = await buildOperationalCaseIdempotencyIdentity(actor, key, input, scope);
  const [a, b] = await Promise.all([
    reserveOperationalCaseIntake(db, identity, "case-a", record("case-a"), recommendation, actor.role, actor.id),
    reserveOperationalCaseIntake(db, identity, "case-b", record("case-b"), recommendation, actor.role, actor.id)
  ]);
  assert.equal(a.ok, true); assert.equal(b.ok, true);
  assert.equal([a.created, b.created].filter(Boolean).length, 1);
  assert.equal(a.caseId, b.caseId);
  assert.deepEqual(a.recommendation, recommendation);
  assert.deepEqual(b.recommendation, recommendation);
  assert.equal(a.status,'OPEN');
  assert.equal(b.status,'OPEN');
  assert.equal(db.count("operational_cases"), 1);
  assert.equal(db.count("copilot_log"), 1);
  assert.equal(db.count("activity_journal"), 1);
  db.close();
});

test("reusing a key with changed input conflicts and creates no second case", async () => {
  const db = new SqliteD1(), key = randomUUID(), firstIdentity = await buildOperationalCaseIdempotencyIdentity(actor, key, input, scope);
  const changedIdentity = await buildOperationalCaseIdempotencyIdentity(actor, key, { ...input, description: "Changed request" }, scope);
  const first = await reserveOperationalCaseIntake(db, firstIdentity, "case-a", record("case-a"), recommendation, actor.role, actor.id);
  const replay = await reserveOperationalCaseIntake(db, changedIdentity, "case-b", record("case-b"), recommendation, actor.role, actor.id);
  assert.equal(first.created, true);
  assert.deepEqual(replay, { ok: false, error: "IDEMPOTENCY_KEY_REUSED" });
  assert.equal(db.count("operational_cases"), 1);
  db.close();
});

test("different idempotency keys create separate cases", async () => {
  const db = new SqliteD1();
  const identityA = await buildOperationalCaseIdempotencyIdentity(actor, randomUUID(), input, scope);
  const identityB = await buildOperationalCaseIdempotencyIdentity(actor, randomUUID(), input, scope);
  const a = await reserveOperationalCaseIntake(db, identityA, "case-a", record("case-a"), recommendation, actor.role, actor.id);
  const b = await reserveOperationalCaseIntake(db, identityB, "case-b", record("case-b"), recommendation, actor.role, actor.id);
  assert.equal(a.created, true); assert.equal(b.created, true);
  assert.equal(db.count("operational_cases"), 2);
  db.close();
});

test("case insert failure rolls back the idempotency claim", async () => {
  const db = new SqliteD1();
  db.db.exec("CREATE TRIGGER reject_case BEFORE INSERT ON operational_cases BEGIN SELECT RAISE(ABORT,'test failure'); END;");
  const identity = await buildOperationalCaseIdempotencyIdentity(actor, randomUUID(), input, scope);
  const result = await reserveOperationalCaseIntake(db, identity, "case-a", record("case-a"), recommendation, actor.role, actor.id);
  assert.deepEqual(result, { ok: false, error: "IDEMPOTENCY_STORAGE_UNAVAILABLE" });
  assert.equal(db.count("idempotency_records"), 0);
  assert.equal(db.count("operational_cases"), 0);
  db.close();
});

test("missing idempotency storage fails closed", async () => {
  const identity = await buildOperationalCaseIdempotencyIdentity(actor, randomUUID(), input, scope);
  assert.deepEqual(await reserveOperationalCaseIntake({}, identity, "case-a", record("case-a"), recommendation, actor.role, actor.id), { ok: false, error: "IDEMPOTENCY_STORAGE_UNAVAILABLE" });
});

test("replay keeps intake response stable and exposes current case state", async () => {
  const db = new SqliteD1(), key = randomUUID(), identity = await buildOperationalCaseIdempotencyIdentity(actor, key, input, scope);
  const first = await reserveOperationalCaseIntake(db, identity, "case-a", record("case-a"), recommendation, actor.role, actor.id);
  db.prepare("UPDATE operational_cases SET status=? WHERE id=?").bind("EXECUTING", first.caseId).run();
  const replay = await reserveOperationalCaseIntake(db, identity, "case-b", record("case-b"), recommendation, actor.role, actor.id);
  assert.equal(first.created, true);
  assert.equal(replay.created, false);
  assert.equal(replay.caseId, first.caseId);
  assert.equal(replay.status, "EXECUTING");
  assert.deepEqual(replay.recommendation, recommendation);
  assert.equal(db.count("operational_cases"), 1);
  db.close();
});

\ntest("invalid or missing idempotency key is rejected before scope D1 lookups", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const start = source.indexOf("async function createOperationalCase(request, env) {");
  const end = source.indexOf("async function getTableColumns(env, table) {", start);
  assert.ok(start >= 0 && end > start, "route source boundaries must exist");
  const route = source.slice(start, end);
  const auth = route.indexOf("requireAuthRole(request,env,['gerante'])");
  const keyCheck = route.indexOf("normalizeOperationalCaseIdempotencyKey(request.headers.get('Idempotency-Key'))");
  const scopeRead = route.indexOf("getTableColumns(env,'missions')");
  const profileRead = route.indexOf("env.DB.prepare(\"SELECT id FROM clients");
  assert.ok(auth >= 0 && keyCheck > auth, "authentication must precede the idempotency-key check");
  assert.ok(scopeRead < 0 || keyCheck < scopeRead, "key validation must precede mission schema/query reads");
  assert.ok(profileRead < 0 || keyCheck < profileRead, "key validation must precede profile reads");
  assert.ok(route.indexOf("if(!idempotencyKey)") > keyCheck, "invalid keys must fail immediately");
});
