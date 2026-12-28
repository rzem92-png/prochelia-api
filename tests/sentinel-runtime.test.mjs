import test from "node:test";
import assert from "node:assert/strict";
import { validateSentinelEnvelope } from "../src/sentinel/runtime.js";

const base = {
  event_id: "a".repeat(32),
  correlation_id: "preview-run:123",
  occurred_at: "2026-12-28T10:00:00.000Z"
};

test("SENTINEL accepts bounded Preview heartbeat metadata", () => {
  assert.deepEqual(validateSentinelEnvelope({
    ...base, event_type: "HEARTBEAT", component: "API_PREVIEW", status: "HEALTHY"
  }), { ok: true });
});

test("SENTINEL rejects unknown fields, invalid components and invalid timestamps", () => {
  assert.equal(validateSentinelEnvelope({
    ...base, event_type: "HEARTBEAT", component: "PRODUCTION", status: "HEALTHY"
  }).ok, false);
  assert.equal(validateSentinelEnvelope({
    ...base, event_type: "HEARTBEAT", component: "API_PREVIEW", status: "HEALTHY",
    raw_logs: "must-not-be-accepted"
  }).reason, "INVALID_EVENT");
  assert.equal(validateSentinelEnvelope({
    ...base, occurred_at: "not-a-date", event_type: "HEARTBEAT",
    component: "API_PREVIEW", status: "HEALTHY"
  }).ok, false);
});

test("SENTINEL accepts only PII-free bounded security findings", () => {
  const valid = {
    ...base, event_type: "SECURITY_FINDING",
    finding: {
      severity: "HIGH", category: "TENANT_ISOLATION",
      title: "Tenant isolation regression",
      summary: "A synthetic cross-tenant access check was rejected.",
      evidence_refs: ["ci-run:123", "test:tenant-boundary"]
    }
  };
  assert.deepEqual(validateSentinelEnvelope(valid), { ok: true });
  for (const summary of ["password=supersecretvalue123", "contact person@example.com", "phone 06 12 34 56 78"]) {
    assert.equal(validateSentinelEnvelope({
      ...valid, finding: { ...valid.finding, summary }
    }).ok, false);
  }
});

test("SENTINEL audit events reject arbitrary payload fields", () => {
  assert.deepEqual(validateSentinelEnvelope({
    ...base, event_type: "AUDIT_EVENT",
    details: { event_name: "CONTROL_CHECK_COMPLETED", result: "PASS", evidence_ref: "ci:123" }
  }), { ok: true });
  assert.equal(validateSentinelEnvelope({
    ...base, event_type: "AUDIT_EVENT",
    details: { event_name: "CONTROL_CHECK_COMPLETED", result: "PASS", customer_email: "x@y.test" }
  }).ok, false);
});

test("SENTINEL rejects malformed envelopes and unknown event types", () => {
  assert.equal(validateSentinelEnvelope(null).reason, "INVALID_EVENT");
  assert.equal(validateSentinelEnvelope({ ...base, event_type: "RAW_LOG" }).reason, "INVALID_EVENT");
});
