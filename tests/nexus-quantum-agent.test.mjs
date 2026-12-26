import test from "node:test";
import assert from "node:assert/strict";
import {
  validateQuantumTask, planQuantumTick, quantumRetryDelay,
  quantumLeaseIsExpired, NEXUS_QUANTUM_LIMITS
} from "../src/nexus-quantum-agent.js";

const task = (overrides = {}) => ({
  id: "task-1", tenantId: "tenant-a", type: "CI_STATUS", priority: "NORMAL", ...overrides
});

test("accepts only bounded allowlisted metadata tasks", () => {
  const result = validateQuantumTask(task());
  assert.equal(result.ok, true);
  assert.equal(result.executionAllowed, false);
  assert.equal(result.approvalRequired, true);
});

test("rejects unknown task types, missing tenant and command-like payloads", () => {
  assert.equal(validateQuantumTask(task({ type: "RUN_SHELL" })).code, "TASK_TYPE_NOT_ALLOWLISTED");
  assert.equal(validateQuantumTask(task({ tenantId: "" })).code, "IDENTITY_REQUIRED");
  assert.equal(validateQuantumTask(task({ payload: { command: "rm -rf /" } })).code, "PAYLOAD_NOT_BOUNDED");
  assert.equal(validateQuantumTask(task({ payload: { "bad key": "x" } })).code, "PAYLOAD_NOT_BOUNDED");
});

test("rejects all non-empty payloads until a typed metadata schema exists", () => {
  assert.equal(validateQuantumTask(task({ payload: {} })).ok, true);
  assert.equal(validateQuantumTask(task({ payload: { note: "x".repeat(100_000) } })).code, "PAYLOAD_NOT_BOUNDED");
  const nestedPayload = { metadata: { nested: { token: "secret" } } };
  assert.equal(validateQuantumTask(task({ payload: nestedPayload })).code, "PAYLOAD_NOT_BOUNDED");
  assert.equal(validateQuantumTask(task({ payload: { items: Array(10_000).fill("x") } })).code, "PAYLOAD_NOT_BOUNDED");
  assert.equal(validateQuantumTask(task({ payload: new Date() })).code, "PAYLOAD_NOT_BOUNDED");
  assert.equal(validateQuantumTask(task({ payload: [] })).code, "INVALID_PAYLOAD");
});

test("tick sorts priority, quarantines unknown work and never authorizes execution", () => {
  const result = planQuantumTick({
    now: 1000,
    tasks: [task({ id: "z", priority: "LOW" }), task({ id: "a", priority: "URGENT" }),
      task({ id: "bad", type: "DEPLOY_PRODUCTION" })]
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.accepted.map((item) => item.id), ["a", "z"]);
  assert.equal(result.quarantined[0].code, "TASK_TYPE_NOT_ALLOWLISTED");
  assert.equal(result.executionAllowed, false);
  assert.equal(result.approvalRequired, true);
});

test("rejects invalid clocks and oversized batches", () => {
  assert.equal(planQuantumTick({ now: -1, tasks: [] }).code, "INVALID_CLOCK");
  assert.equal(planQuantumTick({ now: 1, tasks: Array(21).fill(task()) }).code, "INVALID_BATCH");
});

test("retry delay is bounded exponential backoff", () => {
  assert.equal(quantumRetryDelay(1), 30_000);
  assert.equal(quantumRetryDelay(3), 120_000);
  assert.equal(quantumRetryDelay(5), 480_000);
  assert.equal(quantumRetryDelay(6), null);
});

test("expired or malformed leases are treated as expired", () => {
  assert.equal(quantumLeaseIsExpired({ expiresAt: 50 }, 50), true);
  assert.equal(quantumLeaseIsExpired({ expiresAt: 51 }, 50), false);
  assert.equal(quantumLeaseIsExpired(null, 50), true);
});

test("agent has no autonomous production, payment or destructive access", () => {
  assert.deepEqual(NEXUS_QUANTUM_LIMITS, {
    maxBatch: 20, maxAttempts: 5, baseBackoffMs: 30_000,
    maxBackoffMs: 21_600_000, autonomousExecution: false,
    productionAccess: false, paymentAccess: false, destructiveAccess: false
  });
});
