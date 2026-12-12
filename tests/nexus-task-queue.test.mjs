import test from "node:test";
import assert from "node:assert/strict";
import {
  createNexusTaskQueue,
  enqueueNexusTask,
  claimNextNexusTask,
  settleNexusTask,
  recoverExpiredNexusTaskLeases,
  NEXUS_TASK_QUEUE_LIMITS,
  recordNexusTaskProgress
} from "../src/belybuz/nexus-task-queue.js";

const input = (task_id="task-1") => ({
  task_id,
  objective: "Review operational continuity and identify evidence gaps",
  domains: ["OPERATIONS"],
  risk: "LOW"
});

test("enqueues a tenant-local task and makes duplicate submission idempotent", () => {
  const first = enqueueNexusTask(createNexusTaskQueue(), input(), 1000);
  assert.equal(first.code, "TASK_ENQUEUED");
  assert.equal(first.task.status, "QUEUED");
  const duplicate = enqueueNexusTask(first.queue, input(), 1001);
  assert.equal(duplicate.code, "TASK_ALREADY_EXISTS");
  assert.equal(Object.keys(duplicate.queue.tasks).length, 1);
});

test("rejects conflicting task IDs, malformed inputs and prototype keys", () => {
  const first = enqueueNexusTask(createNexusTaskQueue(), input(), 1000);
  assert.equal(enqueueNexusTask(first.queue, { ...input(), objective: "A different sufficiently long objective" }, 1001).code, "TASK_ID_CONFLICT");
  assert.equal(enqueueNexusTask(createNexusTaskQueue(), { ...input(), task_id: "__proto__" }, 1000).code, "INVALID_TASK");
  assert.equal(enqueueNexusTask(createNexusTaskQueue(), { ...input(), objective: "short" }, 1000).code, "INVALID_TASK");
  assert.equal(enqueueNexusTask(createNexusTaskQueue(), { ...input(), domains: ["UNKNOWN"] }, 1000).code, "INVALID_TASK");
  assert.equal(enqueueNexusTask(createNexusTaskQueue(), { ...input(), domains: ["OPERATIONS", "OPERATIONS"] }, 1000).code, "INVALID_TASK");
  assert.equal(enqueueNexusTask(createNexusTaskQueue(), { ...input(), objective: "Investigate contact patient@example.com now" }, 1000).code, "SENSITIVE_TASK_INPUT");
  assert.equal(enqueueNexusTask(createNexusTaskQueue(), { ...input(), objective: "Investigate leaked token=ghp_abcdefghijklmnopqrstuvwxyz123456" }, 1000).code, "SENSITIVE_TASK_INPUT");
});

test("claims oldest ready work and requires a live lease to settle", () => {
  let queue = createNexusTaskQueue();
  queue = enqueueNexusTask(queue, input("task-a"), 1000).queue;
  queue = enqueueNexusTask(queue, input("task-b"), 1001).queue;
  const claim = claimNextNexusTask(queue, 2000);
  assert.equal(claim.task.task_id, "task-a");
  assert.equal(claim.task.status, "RUNNING");
  const settled = settleNexusTask(claim.queue, "task-a", { ok: true }, 2001);
  assert.equal(settled.code, "TASK_SUCCEEDED");
  assert.equal(settleNexusTask(settled.queue, "task-a", { ok: true }, 2002).code, "TASK_ALREADY_TERMINAL");
  assert.equal(settleNexusTask(claim.queue, "task-a", { ok: true }, 2000 + NEXUS_TASK_QUEUE_LIMITS.lease_ms + 1).code, "TASK_LEASE_NOT_HELD");
});

test("retries retryable failures with bounded attempts and backoff", () => {
  let queue = enqueueNexusTask(createNexusTaskQueue(), input(), 1000).queue;
  for (let attempt = 1; attempt <= NEXUS_TASK_QUEUE_LIMITS.max_attempts; attempt += 1) {
    const claim = claimNextNexusTask(queue, 1000 + (attempt - 1) * 120000);
    assert.equal(claim.task.attempts, attempt);
    const settled = settleNexusTask(claim.queue, "task-1", { ok: false, retryable: true, error: "temporary model outage" }, 1001 + (attempt - 1) * 120000);
    queue = settled.queue;
    if (attempt < NEXUS_TASK_QUEUE_LIMITS.max_attempts) assert.equal(settled.code, "TASK_RETRY_SCHEDULED");
    else assert.equal(settled.code, "TASK_FAILED");
  }
  assert.equal(queue.tasks["task-1"].status, "FAILED");
});

test("recovers expired worker leases and expires tasks beyond their TTL", () => {
  const queue = enqueueNexusTask(createNexusTaskQueue(), input(), 1000).queue;
  const claim = claimNextNexusTask(queue, 1001);
  const recovered = recoverExpiredNexusTaskLeases(claim.queue, 1001 + NEXUS_TASK_QUEUE_LIMITS.lease_ms + 1);
  assert.equal(recovered.queue.tasks["task-1"].status, "QUEUED");
  const expired = claimNextNexusTask(recovered.queue, 1000 + NEXUS_TASK_QUEUE_LIMITS.task_ttl_ms + 1);
  assert.equal(expired.queue.tasks["task-1"].status, "EXPIRED");
});

test("caps the number of active tasks", () => {
  let queue = createNexusTaskQueue();
  for (let index = 0; index < NEXUS_TASK_QUEUE_LIMITS.max_tasks; index += 1) {
    queue = enqueueNexusTask(queue, input(`task-${index}`), 1000).queue;
  }
  assert.equal(enqueueNexusTask(queue, input("overflow"), 1000).code, "TASK_QUEUE_FULL");
});


test("persists bounded specialist progress idempotently under a live task lease", () => {
  const queued = enqueueNexusTask(createNexusTaskQueue(), input(), 1000);
  const claimed = claimNextNexusTask(queued.queue, 1001);
  const report = { summary: "Operational risks identified", confidence: "MEDIUM" };
  const saved = recordNexusTaskProgress(claimed.queue, "task-1", "operations", report, 1, 1002);
  assert.equal(saved.code, "TASK_PROGRESS_RECORDED");
  assert.deepEqual(saved.task.reports.operations, report);
  assert.equal(saved.task.next_agent_index, 1);
  assert.equal(recordNexusTaskProgress(claimed.queue, "task-1", "operations", report, 2, 1002).code, "INVALID_TASK_PROGRESS_INDEX");
  assert.equal(recordNexusTaskProgress(saved.queue, "task-1", "operations", report, 2, 1003).code, "TASK_PROGRESS_CONFLICT");
  assert.equal(recordNexusTaskProgress(claimed.queue, "task-1", "legal", report, 1, 1002).code, "SPECIALIST_NOT_ASSIGNED");
  assert.equal(recordNexusTaskProgress(saved.queue, "task-1", "auditor", report, 2, 1003).code, "TASK_PROGRESS_RECORDED");
  const duplicate = recordNexusTaskProgress(saved.queue, "task-1", "operations", report, 1, 1003);
  assert.equal(duplicate.code, "TASK_PROGRESS_ALREADY_RECORDED");
  assert.equal(recordNexusTaskProgress(saved.queue, "task-1", "operations", { summary: "Conflicting report" }, 1, 1004).code, "TASK_PROGRESS_CONFLICT");
  assert.equal(recordNexusTaskProgress(saved.queue, "task-1", "legal", { summary: "Late" }, 2, 1001 + NEXUS_TASK_QUEUE_LIMITS.lease_ms + 1).code, "TASK_LEASE_NOT_HELD");
  assert.equal(recordNexusTaskProgress(saved.queue, "task-1", "legal", { summary: "x".repeat(7000) }, 2, 1004).code, "TASK_PROGRESS_TOO_LARGE");
});

test("holds independent audit until every assigned specialist has reported", () => {
  const multi = { ...input(), domains: ["OPERATIONS", "LEGAL"] };
  const queued = enqueueNexusTask(createNexusTaskQueue(), multi, 1000);
  const claimed = claimNextNexusTask(queued.queue, 1001);
  const operations = recordNexusTaskProgress(claimed.queue, "task-1", "operations", { summary: "Operations review complete" }, 1, 1002);
  assert.equal(operations.code, "TASK_PROGRESS_RECORDED");
  assert.equal(recordNexusTaskProgress(operations.queue, "task-1", "auditor", { summary: "Premature audit" }, 2, 1003).code, "INDEPENDENT_AUDIT_NOT_READY");
  const legal = recordNexusTaskProgress(operations.queue, "task-1", "legal", { summary: "Legal review complete" }, 2, 1004);
  assert.equal(legal.code, "TASK_PROGRESS_RECORDED");
  assert.equal(recordNexusTaskProgress(legal.queue, "task-1", "auditor", { summary: "Independent review complete" }, 3, 1005).code, "TASK_PROGRESS_RECORDED");
});


test("rejects malformed persisted queues instead of silently dropping corrupt task records", () => {
  const malformed = {
    version: 1,
    tasks: {
      "broken-task": {
        task_id: "broken-task",
        objective: "A valid objective for testing",
        domains: ["OPERATIONS"],
        risk: "LOW",
        status: "RUNNING",
        attempts: 1,
        created_at: 1000,
        updated_at: 1001,
        expires_at: 2000,
        lease_until: null,
        next_attempt_at: 1000,
        reports: {}
      }
    }
  };
  assert.equal(claimNextNexusTask(malformed, 1002).code, "INVALID_QUEUE");
  assert.equal(enqueueNexusTask(malformed, input("new-task"), 1002).code, "INVALID_TASK");
});

test("lease expiry is exclusive: a worker cannot settle or append progress at the exact expiry instant", () => {
  const queued = enqueueNexusTask(createNexusTaskQueue(), input(), 1000);
  const claim = claimNextNexusTask(queued.queue, 1001);
  const expiry = claim.task.lease_until;
  assert.equal(settleNexusTask(claim.queue, "task-1", { ok: true }, expiry).code, "TASK_LEASE_NOT_HELD");
  assert.equal(recordNexusTaskProgress(
    claim.queue, "task-1", "operations", { summary: "Review complete" }, 1, expiry
  ).code, "TASK_LEASE_NOT_HELD");
  assert.equal(recoverExpiredNexusTaskLeases(claim.queue, expiry).queue.tasks["task-1"].status, "QUEUED");
});

test("rejects sensitive specialist reports and unexpected settlement fields", () => {
  const queued = enqueueNexusTask(createNexusTaskQueue(), input(), 1000);
  const claim = claimNextNexusTask(queued.queue, 1001);
  assert.equal(recordNexusTaskProgress(
    claim.queue, "task-1", "operations",
    { summary: "Contact patient@example.com for the details" }, 1, 1002
  ).code, "SENSITIVE_TASK_PROGRESS");
  assert.equal(settleNexusTask(
    claim.queue, "task-1", { ok: true, execute_payment: true }, 1002
  ).code, "INVALID_TASK_SETTLEMENT");
});

test("rejects unsafe timestamps and malformed task identifiers in transition APIs", () => {
  assert.equal(enqueueNexusTask(createNexusTaskQueue(), input(), -1).code, "INVALID_TASK");
  assert.equal(claimNextNexusTask(createNexusTaskQueue(), Number.NaN).code, "INVALID_QUEUE");
  assert.equal(settleNexusTask(createNexusTaskQueue(), "__proto__", { ok: true }, 1000).code, "INVALID_TASK_SETTLEMENT");
});
