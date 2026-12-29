import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { ForgeRuntime } from "../src/forge/runtime.js";

function makeContext() {
  const database = new DatabaseSync(":memory:");
  let alarmAt = null;
  const sql = {
    exec(statement, ...params) {
      const trimmed = statement.trimStart();
      if (/^(CREATE|DROP|ALTER|BEGIN|COMMIT|ROLLBACK|PRAGMA)\b/i.test(trimmed)) {
        database.exec(statement);
        return { toArray: () => [] };
      }
      if (/^SELECT\b/i.test(trimmed)) {
        const rows = database.prepare(statement).all(...params);
        return { toArray: () => rows };
      }
      database.prepare(statement).run(...params);
      return { toArray: () => [] };
    }
  };
  const ctx = {
    storage: {
      sql,
      async setAlarm(timestamp) { alarmAt = timestamp; },
      async deleteAlarm() { alarmAt = null; },
      get alarmAt() { return alarmAt; }
    },
    blockConcurrencyWhile(callback) {
      this.ready = Promise.resolve().then(callback);
      return this.ready;
    }
  };
  return { ctx, database };
}

async function makeRuntime() {
  const { ctx, database } = makeContext();
  const runtime = new ForgeRuntime(ctx, {});
  await ctx.ready;
  return { runtime, ctx, database };
}

async function digest(value) {
  const bytes = new TextEncoder().encode(value);
  const result = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(result)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

const ORG = "org-alpha";
const TASK = "a".repeat(64);
const OBJECTIVE = "Auditer la sécurité et la robustesse du runtime FORGE.";
const QUEUE = agent => `nexus-specialist-${agent.repeat(64)}`;

async function createReadyJob(runtime, taskId = TASK, org = ORG) {
  const objectiveHash = await digest(OBJECTIVE);
  const created = await runtime.createJob({
    task_id: taskId, organization_id: org, objective: OBJECTIVE,
    objective_hash: objectiveHash, domains: ["ENGINEERING", "SECURITY"], risk: "MEDIUM"
  });
  assert.equal(created.ok, true);
  for (const agent of ["engineering", "cyber", "auditor"]) {
    const recorded = await runtime.recordQueueItem({
      task_id: taskId, organization_id: org, agent_id: agent,
      queue_id: QUEUE(agent === "engineering" ? "a" : agent === "cyber" ? "b" : "c")
    });
    assert.equal(recorded.ok, true, JSON.stringify(recorded));
  }
  return created.job;
}

test("Durable Object SQLite schema initializes and audit ledger rejects UPDATE/DELETE", async () => {
  const { runtime, database } = await makeRuntime();
  const hash = await digest(OBJECTIVE);
  const created = await runtime.createJob({
    task_id: TASK, organization_id: ORG, objective: OBJECTIVE,
    objective_hash: hash, domains: ["ENGINEERING", "SECURITY"], risk: "MEDIUM"
  });
  assert.equal(created.ok, true);
  assert.throws(() => database.prepare("UPDATE forge_audit_events SET event_type = 'TAMPERED'").run(),
    /FORGE_AUDIT_APPEND_ONLY/);
  assert.throws(() => database.prepare("DELETE FROM forge_audit_events").run(),
    /FORGE_AUDIT_APPEND_ONLY/);
});

test("Durable Object recomputes objective hash and rejects tampering before persistence", async () => {
  const { runtime, database } = await makeRuntime();
  const result = await runtime.createJob({
    task_id: TASK, organization_id: ORG, objective: OBJECTIVE,
    objective_hash: "f".repeat(64), domains: ["ENGINEERING", "SECURITY"], risk: "MEDIUM"
  });
  assert.deepEqual(result, { ok: false, error: "FORGE_OBJECTIVE_HASH_MISMATCH" });
  assert.equal(database.prepare("SELECT COUNT(*) AS count FROM forge_jobs").get().count, 0);
});

test("Durable Object enforces organization-scoped job reads", async () => {
  const { runtime } = await makeRuntime();
  await createReadyJob(runtime);
  assert.equal((await runtime.getJob({ task_id: TASK, organization_id: ORG })).ok, true);
  assert.deepEqual(await runtime.getJob({ task_id: TASK, organization_id: "org-other" }),
    { ok: false, error: "FORGE_JOB_NOT_FOUND" });
});

test("separate organization Durable Objects cannot observe each other's jobs", async () => {
  const tenantA = await makeRuntime();
  const tenantB = await makeRuntime();
  const objectiveHash = await digest(OBJECTIVE);
  const input = org => ({
    task_id: TASK, organization_id: org, objective: OBJECTIVE,
    objective_hash: objectiveHash, domains: ["ENGINEERING", "SECURITY"], risk: "MEDIUM"
  });
  assert.equal((await tenantA.runtime.createJob(input("org-alpha"))).ok, true);
  assert.equal((await tenantB.runtime.createJob(input("org-beta"))).ok, true);
  assert.equal((await tenantA.runtime.getJob({ task_id: TASK, organization_id: "org-alpha" })).ok, true);
  assert.equal((await tenantA.runtime.getJob({ task_id: TASK, organization_id: "org-beta" })).ok, false);
  assert.equal((await tenantB.runtime.getJob({ task_id: TASK, organization_id: "org-beta" })).ok, true);
  assert.equal((await tenantB.runtime.getJob({ task_id: TASK, organization_id: "org-alpha" })).ok, false);
});

test("concurrent identical job submissions are idempotent and do not duplicate the audit create event", async () => {
  const { runtime, database } = await makeRuntime();
  const objectiveHash = await digest(OBJECTIVE);
  const input = {
    task_id: TASK, organization_id: ORG, objective: OBJECTIVE,
    objective_hash: objectiveHash, domains: ["ENGINEERING", "SECURITY"], risk: "MEDIUM"
  };
  const results = await Promise.all([runtime.createJob(input), runtime.createJob(input)]);
  assert.equal(results.every(result => result.ok), true);
  assert.equal(results.filter(result => result.duplicate).length, 1);
  assert.equal(database.prepare("SELECT COUNT(*) AS count FROM forge_jobs").get().count, 1);
  assert.equal(database.prepare("SELECT COUNT(*) AS count FROM forge_audit_events WHERE event_type = 'JOB_CREATED'").get().count, 1);
});

test("Durable Object enforces specialist queue idempotency and rejects conflicting IDs", async () => {
  const { runtime } = await makeRuntime();
  const hash = await digest(OBJECTIVE);
  await runtime.createJob({
    task_id: TASK, organization_id: ORG, objective: OBJECTIVE,
    objective_hash: hash, domains: ["ENGINEERING", "SECURITY"], risk: "MEDIUM"
  });
  const first = await runtime.recordQueueItem({
    task_id: TASK, organization_id: ORG, agent_id: "engineering", queue_id: QUEUE("a")
  });
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.equal((await runtime.recordQueueItem({
    task_id: TASK, organization_id: ORG, agent_id: "engineering", queue_id: QUEUE("a")
  })).duplicate, true);
  assert.deepEqual(await runtime.recordQueueItem({
    task_id: TASK, organization_id: ORG, agent_id: "engineering", queue_id: QUEUE("d")
  }), { ok: false, error: "FORGE_QUEUE_ID_CONFLICT" });
});

test("Durable Object accepts exact ADVISORY_READY replay and rejects rewritten results", async () => {
  const { runtime, ctx } = await makeRuntime();
  await createReadyJob(runtime);
  const result = { summary: "Three reviews reconciled", execution_enabled: false };
  const resultHash = await digest(JSON.stringify(result));
  const first = await runtime.setStatus({
    task_id: TASK, organization_id: ORG, status: "ADVISORY_READY",
    result_hash: resultHash, result
  });
  assert.equal(first.ok, true);
  assert.equal(first.job.status, "ADVISORY_READY");
  assert.ok(ctx.storage.alarmAt);
  const replay = await runtime.setStatus({
    task_id: TASK, organization_id: ORG, status: "ADVISORY_READY",
    result_hash: resultHash, result
  });
  assert.equal(replay.ok, true);
  assert.equal(replay.duplicate, true);
  const rewritten = await runtime.setStatus({
    task_id: TASK, organization_id: ORG, status: "ADVISORY_READY",
    result_hash: await digest(JSON.stringify({ summary: "rewritten" })),
    result: { summary: "rewritten" }
  });
  assert.deepEqual(rewritten, { ok: false, error: "FORGE_TERMINAL_STATE" });
  assert.deepEqual(await runtime.setStatus({
    task_id: TASK, organization_id: ORG, status: "FAILED"
  }), { ok: false, error: "FORGE_INVALID_STATUS_TRANSITION" });
});

test("Durable Object rechecks state after async digest to reject concurrent result races", async () => {
  const { runtime } = await makeRuntime();
  await createReadyJob(runtime);
  const resultA = { summary: "Review A" };
  const resultB = { summary: "Review B" };
  const [hashA, hashB] = await Promise.all([
    digest(JSON.stringify(resultA)), digest(JSON.stringify(resultB))
  ]);
  const outcomes = await Promise.all([
    runtime.setStatus({ task_id: TASK, organization_id: ORG, status: "ADVISORY_READY",
      result_hash: hashA, result: resultA }),
    runtime.setStatus({ task_id: TASK, organization_id: ORG, status: "ADVISORY_READY",
      result_hash: hashB, result: resultB })
  ]);
  assert.equal(outcomes.filter(item => item.ok).length, 1);
  assert.equal(outcomes.filter(item => !item.ok).length, 1);
  assert.equal(outcomes.find(item => !item.ok).error, "FORGE_TERMINAL_STATE");
});

test("Durable Object expires advisory results and records an append-only expiry event", async () => {
  const { runtime, database } = await makeRuntime();
  await createReadyJob(runtime);
  const result = { summary: "Temporary advisory", execution_enabled: false };
  const resultHash = await digest(JSON.stringify(result));
  await runtime.setStatus({
    task_id: TASK, organization_id: ORG, status: "ADVISORY_READY",
    result_hash: resultHash, result
  });
  database.prepare("UPDATE forge_jobs SET result_expires_at = ? WHERE task_id = ?")
    .run("2000-01-01T00:00:00.000Z", TASK);
  const fetched = await runtime.getJob({ task_id: TASK, organization_id: ORG });
  assert.equal(fetched.job.status, "ADVISORY_READY");
  assert.equal(fetched.job.result, null);
  const event = database.prepare("SELECT event_type FROM forge_audit_events WHERE event_type = 'ADVISORY_RESULT_EXPIRED'").get();
  assert.equal(event.event_type, "ADVISORY_RESULT_EXPIRED");
});
