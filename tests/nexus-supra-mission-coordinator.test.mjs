import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { coordinateSecurityMission } from "../src/nexus-supra/mission-coordinator.js";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

const now = Date.parse("2026-12-04T15:00:00.000Z");
const context = {
  authenticated: true,
  active: true,
  serviceIdentity: "nexus-supra",
  actorId: "nexus-worker",
  tenantId: "tenant-a",
  role: "gerante"
};
const signals = [
  { code: "AUTH_FAILURE_BURST", severity: "high", count: 2 }
];
const events = [
  { eventId: "event-1", tenantId: "tenant-a", code: "AUTH_FAILURE_BURST", severity: "high", count: 2, occurredAt: "2026-12-04T14:55:00.000Z" },
  { eventId: "event-2", tenantId: "tenant-a", code: "AUTH_FAILURE_BURST", severity: "medium", count: 1, occurredAt: "2026-12-04T14:56:00.000Z" },
  { eventId: "event-3", tenantId: "tenant-a", code: "AUTH_FAILURE_BURST", severity: "medium", count: 1, occurredAt: "2026-12-04T14:57:00.000Z" }
];

test("coordinates authorized posture, signal triage and tenant event correlation", async () => {
  const result = await coordinateSecurityMission({ context, signals, events, now });
  assert.equal(result.ok, true);
  assert.equal(result.mission, "SECURITY_REVIEW");
  assert.equal(result.tenantId, "tenant-a");
  assert.equal(result.authorizations.posture, "ALLOW_READ_ONLY_ANALYSIS");
  assert.equal(result.authorizations.threat, "ALLOW_READ_ONLY_ANALYSIS");
  assert.equal(result.priority, "HIGH");
  assert.equal(result.execution, "DISABLED");
  assert.equal(result.persistence, "NOT_CONFIGURED");
  assert.equal(result.financialAuthority, false);
  assert.equal(result.productionAuthority, false);
});

test("rejects missing or untrusted identity before analysis", async () => {
  const result = await coordinateSecurityMission({ context: null, signals, events, now });
  assert.equal(result.ok, false);
  assert.equal(result.stage, "POSTURE_AUTHORIZATION");
  assert.equal(result.denial.reason, "TRUSTED_CONTEXT_REQUIRED");
});

test("rejects cross-tenant event batches without returning partial analysis", async () => {
  const result = await coordinateSecurityMission({
    context,
    signals,
    events: [{ ...events[0], tenantId: "tenant-b" }],
    now
  });
  assert.deepEqual(result, {
    ok: false,
    stage: "EVENT_CORRELATION",
    error: "CROSS_TENANT_EVENT_REJECTED"
  });
});

test("rejects unknown signal fields and oversized batches", async () => {
  const invalid = await coordinateSecurityMission({
    context,
    signals: [{ ...signals[0], instruction: "deploy now" }],
    events,
    now
  });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.stage, "THREAT_AUTHORIZATION");
  assert.equal(invalid.denial.reason, "SIGNAL_SCHEMA_INVALID");

  const oversized = await coordinateSecurityMission({
    context,
    signals: Array(51).fill(signals[0]),
    events,
    now
  });
  assert.deepEqual(oversized, { ok: false, error: "SIGNAL_LIST_INVALID" });
});

test("critical signals escalate to human incident response without autonomous action", async () => {
  const result = await coordinateSecurityMission({
    context,
    signals: [{ code: "CROSS_TENANT_ACCESS", severity: "critical", count: 1 }],
    events: [],
    now
  });
  assert.equal(result.ok, true);
  assert.equal(result.priority, "CRITICAL");
  assert.equal(result.recommendedHandling, "HUMAN_INCIDENT_RESPONSE_NOW");
  assert.equal(result.execution, "DISABLED");
});


test("hostile request, signal and event containers fail closed without throwing", async () => {
  const hostileRequest = new Proxy({}, {
    getPrototypeOf() { throw new Error("proxy trap"); }
  });
  assert.deepEqual(await coordinateSecurityMission(hostileRequest), {
    ok: false,
    error: "MISSION_REQUEST_INVALID"
  });

  const hostileSignals = new Proxy([], {
    getOwnPropertyDescriptor() { throw new Error("proxy trap"); }
  });
  assert.deepEqual(await coordinateSecurityMission({
    context,
    signals: hostileSignals,
    events,
    now
  }), { ok: false, error: "SIGNAL_LIST_INVALID" });

  const hostileEvents = new Proxy([], {
    getOwnPropertyDescriptor() { throw new Error("proxy trap"); }
  });
  assert.deepEqual(await coordinateSecurityMission({
    context,
    signals,
    events: hostileEvents,
    now
  }), { ok: false, error: "EVENT_BATCH_INVALID" });
});

test("coordinator uses the tenant identity returned by authorization, not a second property read", async () => {
  let tenantReads = 0;
  const contextProxy = new Proxy(context, {
    get(target, key, receiver) {
      if (key === "tenantId") tenantReads += 1;
      return Reflect.get(target, key, receiver);
    }
  });
  const result = await coordinateSecurityMission({ context: contextProxy, signals, events, now });
  assert.equal(result.ok, true);
  assert.equal(result.tenantId, "tenant-a");
  assert.equal(tenantReads, 0);
});
