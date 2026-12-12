import { NEXUS_DOMAINS, NEXUS_AGENT_CATALOG } from "./nexus-agent-registry.js";
import { containsSensitiveInput } from "./nexus-supra-input-guard.js";

const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const DOMAIN_SET = new Set(NEXUS_DOMAINS);
const MAX_TASKS = 20;
const MAX_OBJECTIVE_CHARS = 1200;
const MAX_ATTEMPTS = 3;
const TASK_TTL_MS = 60 * 60 * 1000;
const LEASE_MS = 2 * 60 * 1000;
const TERMINAL = new Set(["SUCCEEDED", "FAILED", "CANCELLED", "EXPIRED"]);

function result(ok, code, queue = null, task = null) {
  return Object.freeze({ ok, code, queue, task });
}

function validQueue(queue) {
  return queue && typeof queue === "object" && !Array.isArray(queue) &&
    queue.version === 1 && queue.tasks && typeof queue.tasks === "object" &&
    !Array.isArray(queue.tasks);
}

function cleanQueue(queue, now) {
  const tasks = {};
  for (const [id, task] of Object.entries(queue?.tasks || {})) {
    if (!ID.test(id) || !task || typeof task !== "object") continue;
    if (task.expires_at <= now && !TERMINAL.has(task.status)) {
      tasks[id] = { ...task, status: "EXPIRED", lease_until: null, updated_at: now };
    } else {
      tasks[id] = task;
    }
  }
  return { version: 1, tasks };
}

/**
 * Pure state transition helpers for a tenant-scoped durable task queue.
 * Persist the returned queue in the owning tenant's Durable Object storage.
 * This module grants no external tools, write permissions or execution authority.
 */
export function createNexusTaskQueue() {
  return Object.freeze({ version: 1, tasks: Object.freeze({}) });
}

export function enqueueNexusTask(queue, input, now = Date.now()) {
  if (!validQueue(queue) || !input || typeof input !== "object" || Array.isArray(input) ||
      !ID.test(input.task_id || "") || ["__proto__", "constructor", "prototype"].includes(input.task_id) ||
      typeof input.objective !== "string" || input.objective.trim().length < 12 ||
      input.objective.length > MAX_OBJECTIVE_CHARS ||
      !Array.isArray(input.domains) || input.domains.length < 1 || input.domains.length > 7 ||
      input.domains.some((domain) => typeof domain !== "string" || !DOMAIN_SET.has(domain)) ||
      new Set(input.domains).size !== input.domains.length ||
      !["LOW", "MEDIUM", "HIGH", "CRITICAL"].includes(input.risk || "LOW")) {
    return result(false, "INVALID_TASK");
  }
  if (containsSensitiveInput(input.objective)) {
    return result(false, "SENSITIVE_TASK_INPUT");
  }
  const current = cleanQueue(queue, now);
  const existing = current.tasks[input.task_id];
  if (existing) {
    return existing.objective === input.objective &&
      JSON.stringify(existing.domains) === JSON.stringify(input.domains) &&
      existing.risk === (input.risk || "LOW")
      ? result(true, "TASK_ALREADY_EXISTS", current, existing)
      : result(false, "TASK_ID_CONFLICT", current);
  }
  const active = Object.values(current.tasks).filter((task) => !TERMINAL.has(task.status));
  if (active.length >= MAX_TASKS) return result(false, "TASK_QUEUE_FULL", current);
  const task = Object.freeze({
    task_id: input.task_id,
    objective: input.objective.trim(),
    domains: Object.freeze([...input.domains]),
    risk: input.risk || "LOW",
    status: "QUEUED",
    attempts: 0,
    created_at: now,
    updated_at: now,
    expires_at: now + TASK_TTL_MS,
    lease_until: null,
    next_attempt_at: now,
    last_error: null,
    reports: Object.freeze({})
  });
  return result(true, "TASK_ENQUEUED", { version: 1, tasks: { ...current.tasks, [input.task_id]: task } }, task);
}

export function claimNextNexusTask(queue, now = Date.now()) {
  if (!validQueue(queue)) return result(false, "INVALID_QUEUE");
  const current = cleanQueue(queue, now);
  const candidate = Object.values(current.tasks)
    .filter((task) => task.status === "QUEUED" && task.next_attempt_at <= now && task.expires_at > now)
    .sort((a, b) => a.created_at - b.created_at)[0];
  if (!candidate) return result(true, "NO_TASK_READY", current);
  const task = Object.freeze({
    ...candidate,
    status: "RUNNING",
    attempts: candidate.attempts + 1,
    lease_until: now + LEASE_MS,
    updated_at: now
  });
  return result(true, "TASK_CLAIMED", {
    version: 1,
    tasks: { ...current.tasks, [task.task_id]: task }
  }, task);
}

export function settleNexusTask(queue, taskId, outcome, now = Date.now()) {
  if (!validQueue(queue) || !ID.test(taskId || "") || !outcome || typeof outcome !== "object") {
    return result(false, "INVALID_TASK_SETTLEMENT");
  }
  const current = cleanQueue(queue, now);
  const task = current.tasks[taskId];
  if (!task) return result(false, "TASK_NOT_FOUND", current);
  if (TERMINAL.has(task.status)) return result(false, "TASK_ALREADY_TERMINAL", current, task);
  if (task.status !== "RUNNING" || task.lease_until < now) {
    return result(false, "TASK_LEASE_NOT_HELD", current, task);
  }
  if (outcome.ok === true) {
    const settled = Object.freeze({
      ...task,
      status: "SUCCEEDED",
      lease_until: null,
      updated_at: now,
      last_error: null,
      result: typeof outcome.result === "string" ? outcome.result.slice(0, 1200) : "ADVISORY_TASK_COMPLETED"
    });
    return result(true, "TASK_SUCCEEDED", { version: 1, tasks: { ...current.tasks, [taskId]: settled } }, settled);
  }
  const retryable = outcome.retryable === true && task.attempts < MAX_ATTEMPTS && task.expires_at > now;
  const failed = Object.freeze({
    ...task,
    status: retryable ? "QUEUED" : "FAILED",
    lease_until: null,
    next_attempt_at: retryable ? now + Math.min(30_000 * (2 ** (task.attempts - 1)), 5 * 60_000) : now,
    updated_at: now,
    last_error: typeof outcome.error === "string" ? outcome.error.slice(0, 160) : "TASK_FAILED"
  });
  return result(true, retryable ? "TASK_RETRY_SCHEDULED" : "TASK_FAILED", {
    version: 1,
    tasks: { ...current.tasks, [taskId]: failed }
  }, failed);
}

export function recoverExpiredNexusTaskLeases(queue, now = Date.now()) {
  if (!validQueue(queue)) return result(false, "INVALID_QUEUE");
  const current = cleanQueue(queue, now);
  const tasks = { ...current.tasks };
  let recovered = 0;
  for (const [id, task] of Object.entries(tasks)) {
    if (task.status !== "RUNNING" || task.lease_until > now) continue;
    const retryable = task.attempts < MAX_ATTEMPTS && task.expires_at > now;
    tasks[id] = Object.freeze({
      ...task,
      status: retryable ? "QUEUED" : "FAILED",
      lease_until: null,
      next_attempt_at: now,
      updated_at: now,
      last_error: "WORKER_LEASE_EXPIRED"
    });
    recovered += 1;
  }
  return result(true, "EXPIRED_LEASES_RECOVERED", { version: 1, tasks }, null);
}

export const NEXUS_TASK_QUEUE_LIMITS = Object.freeze({
  max_tasks: MAX_TASKS,
  max_attempts: MAX_ATTEMPTS,
  task_ttl_ms: TASK_TTL_MS,
  lease_ms: LEASE_MS
});


/**
 * Records one bounded specialist result while the caller still owns the task lease.
 * Progress is persisted with the queue; completion remains an explicit settlement.
 */
export function recordNexusTaskProgress(queue, taskId, agentId, report, nextAgentIndex, now = Date.now()) {
  if (!validQueue(queue) || !ID.test(taskId || "") ||
      !/^[a-z][a-z0-9_-]{0,63}$/.test(agentId || "") ||
      !report || typeof report !== "object" || Array.isArray(report) ||
      !Number.isInteger(nextAgentIndex) || nextAgentIndex < 0 || nextAgentIndex > 7) {
    return result(false, "INVALID_TASK_PROGRESS");
  }
  let serialized;
  try {
    serialized = JSON.stringify(report);
  } catch {
    return result(false, "INVALID_TASK_PROGRESS");
  }
  if (typeof serialized !== "string" || new TextEncoder().encode(serialized).byteLength > 6000) {
    return result(false, "TASK_PROGRESS_TOO_LARGE");
  }
  const current = cleanQueue(queue, now);
  const task = current.tasks[taskId];
  if (!task) return result(false, "TASK_NOT_FOUND", current);
  if (task.status !== "RUNNING" || task.lease_until < now) {
    return result(false, "TASK_LEASE_NOT_HELD", current, task);
  }
  const reports = task.reports || {};
  const assignedAgentIds = task.domains
    .map((domain) => NEXUS_AGENT_CATALOG.find((agent) => agent.domain === domain)?.id)
    .filter(Boolean);
  if (agentId !== "auditor" && !assignedAgentIds.includes(agentId)) {
    return result(false, "SPECIALIST_NOT_ASSIGNED", current, task);
  }
  if (Object.hasOwn(reports, agentId)) {
    return JSON.stringify(reports[agentId]) === serialized &&
      task.next_agent_index === nextAgentIndex
      ? result(true, "TASK_PROGRESS_ALREADY_RECORDED", current, task)
      : result(false, "TASK_PROGRESS_CONFLICT", current, task);
  }
  const completedSpecialists = assignedAgentIds.filter((assignedId) => Object.hasOwn(reports, assignedId)).length;
  if (agentId === "auditor") {
    if (completedSpecialists !== assignedAgentIds.length) {
      return result(false, "INDEPENDENT_AUDIT_NOT_READY", current, task);
    }
    if (nextAgentIndex !== assignedAgentIds.length + 1) {
      return result(false, "INVALID_TASK_PROGRESS_INDEX", current, task);
    }
  } else if (nextAgentIndex !== completedSpecialists + 1) {
    return result(false, "INVALID_TASK_PROGRESS_INDEX", current, task);
  }
  const updated = Object.freeze({
    ...task,
    reports: Object.freeze({ ...reports, [agentId]: JSON.parse(serialized) }),
    next_agent_index: nextAgentIndex,
    updated_at: now
  });
  return result(true, "TASK_PROGRESS_RECORDED", {
    version: 1,
    tasks: { ...current.tasks, [taskId]: updated }
  }, updated);
}
