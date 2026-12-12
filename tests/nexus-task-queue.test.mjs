import test from "node:test";
import assert from "node:assert/strict";
import {
  createNexusTaskQueue,
  enqueueNexusTask,
  claimNextNexusTask,
  settleNexusTask,
  recoverExpiredNexusTaskLeases,
  NEXUS_TASK_QUEUE_LIMITS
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
