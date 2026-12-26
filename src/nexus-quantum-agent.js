/**
 * Nexus Quantum — bounded orchestration policy for Nexus Supra.
 *
 * This module is deliberately side-effect free. A Durable Object / Worker
 * adapter can call it from alarms or Cron Triggers; it is not a resident
 * process and does not execute tools, deploy code, touch customer data,
 * move money, or mutate production. Unknown work is quarantined.
 */
const TASK_TYPES = new Set([
  "CI_STATUS", "PREVIEW_HEALTH", "SECURITY_REVIEW", "TENANT_ISOLATION_REVIEW",
  "BACKUP_VERIFICATION", "DOCUMENTATION_REVIEW"
]);
const PRIORITIES = new Set(["LOW", "NORMAL", "HIGH", "URGENT"]);
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const MAX_BATCH = 20;
const MAX_ATTEMPTS = 5;
const BASE_BACKOFF_MS = 30_000;
const MAX_BACKOFF_MS = 6 * 60 * 60 * 1000;

function blocked(code) {
  return Object.freeze({ ok: false, code, executionAllowed: false, approvalRequired: true });
}

export function validateQuantumTask(task) {
  if (!task || typeof task !== "object" || Array.isArray(task)) return blocked("INVALID_TASK");
  if (typeof task.id !== "string" || !ID.test(task.id) ||
      typeof task.tenantId !== "string" || !ID.test(task.tenantId)) return blocked("IDENTITY_REQUIRED");
  if (!TASK_TYPES.has(task.type)) return blocked("TASK_TYPE_NOT_ALLOWLISTED");
  if (!PRIORITIES.has(task.priority ?? "NORMAL")) return blocked("INVALID_PRIORITY");
  // No task currently has a reviewed payload schema. Reject all non-empty
  // payloads rather than accepting unbounded strings, nested objects, arrays,
  // or sensitive data under innocuous keys. Add typed schemas before enabling.
  if (task.payload !== undefined) {
    if (!task.payload || typeof task.payload !== "object" || Array.isArray(task.payload)) {
      return blocked("INVALID_PAYLOAD");
    }
    const prototype = Object.getPrototypeOf(task.payload);
    if ((prototype !== Object.prototype && prototype !== null) ||
        Object.keys(task.payload).length !== 0) {
      return blocked("PAYLOAD_NOT_BOUNDED");
    }
  }
  return Object.freeze({
    ok: true, id: task.id, tenantId: task.tenantId, type: task.type,
    priority: task.priority ?? "NORMAL", executionAllowed: false,
    approvalRequired: true
  });
}

export function planQuantumTick(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return blocked("INVALID_TICK");
  const now = Number(input.now);
  if (!Number.isSafeInteger(now) || now < 0) return blocked("INVALID_CLOCK");
  if (!Array.isArray(input.tasks) || input.tasks.length > MAX_BATCH) return blocked("INVALID_BATCH");
  const accepted = [];
  const quarantined = [];
  for (const task of input.tasks) {
    const checked = validateQuantumTask(task);
    if (checked.ok) accepted.push(checked);
    else quarantined.push({ id: typeof task?.id === "string" && ID.test(task.id) ? task.id : null, code: checked.code });
  }
  const rank = { URGENT: 0, HIGH: 1, NORMAL: 2, LOW: 3 };
  accepted.sort((a, b) => rank[a.priority] - rank[b.priority] || a.id.localeCompare(b.id));
  return Object.freeze({
    ok: true, agent: "NEXUS_QUANTUM", mode: "SUPERVISED_ORCHESTRATION",
    evaluatedAt: now, accepted: Object.freeze(accepted),
    quarantined: Object.freeze(quarantined),
    executionAllowed: false, approvalRequired: true,
    nextCheckAfterMs: 60_000
  });
}

export function quantumRetryDelay(attempt) {
  if (!Number.isInteger(attempt) || attempt < 1 || attempt > MAX_ATTEMPTS) return null;
  return Math.min(BASE_BACKOFF_MS * (2 ** (attempt - 1)), MAX_BACKOFF_MS);
}

export function quantumLeaseIsExpired(lease, now) {
  if (!lease || typeof lease !== "object" || !Number.isSafeInteger(now) || now < 0 ||
      !Number.isSafeInteger(lease.expiresAt) || lease.expiresAt < 0) return true;
  return lease.expiresAt <= now;
}

export const NEXUS_QUANTUM_LIMITS = Object.freeze({
  maxBatch: MAX_BATCH,
  maxAttempts: MAX_ATTEMPTS,
  baseBackoffMs: BASE_BACKOFF_MS,
  maxBackoffMs: MAX_BACKOFF_MS,
  autonomousExecution: false,
  productionAccess: false,
  paymentAccess: false,
  destructiveAccess: false
});
