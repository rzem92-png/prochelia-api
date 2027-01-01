import test from "node:test";
import assert from "node:assert/strict";
import {
  assessNexusSupraOperation,
  recordNexusSupraAssessment
} from "../src/nexus-supra-engine.js";

const base = {
  actor: { userId: "user-1", role: "OWNER" },
  tenantId: "tenant-1",
  domain: "security",
  action: "CHECK_SESSION",
  signals: []
};

test("low-risk assessment is monitor-only and can never execute", () => {
  const result = assessNexusSupraOperation(base);
  assert.equal(result.ok, true);
  assert.equal(result.risk, "LOW");
  assert.equal(result.decision, "MONITOR");
  assert.equal(result.executionAllowed, false);
});

test("medium risk requires review", () => {
  const result = assessNexusSupraOperation({
    ...base,
    signals: [{ code: "RATE_LIMIT_NEAR", severity: "MEDIUM", known: true }]
  });
  assert.equal(result.risk, "MEDIUM");
  assert.equal(result.decision, "REVIEW");
  assert.equal(result.approvalRequired, false);
  assert.equal(result.executionAllowed, false);
});

test("high and critical risks are blocked and require approval", () => {
  for (const severity of ["HIGH", "CRITICAL"]) {
    const result = assessNexusSupraOperation({
      ...base,
      signals: [{ code: "SUSPICIOUS_ACTIVITY", severity, known: true }]
    });
    assert.equal(result.risk, severity);
    assert.equal(result.decision, "BLOCK");
    assert.equal(result.approvalRequired, true);
    assert.equal(result.executionAllowed, false);
  }
});

test("unknown signals fail closed as critical", () => {
  const result = assessNexusSupraOperation({
    ...base,
    signals: [{ code: "NEW_DETECTION", severity: "LOW", known: false }]
  });
  assert.equal(result.risk, "CRITICAL");
  assert.equal(result.decision, "BLOCK");
});

test("missing tenant, actor, malformed signals and oversized signal sets fail closed", () => {
  assert.equal(assessNexusSupraOperation({ ...base, tenantId: "" }).code,
    "AUTHENTICATED_TENANT_CONTEXT_REQUIRED");
  assert.equal(assessNexusSupraOperation({ ...base, actor: null }).code,
    "AUTHENTICATED_TENANT_CONTEXT_REQUIRED");
  assert.equal(assessNexusSupraOperation({ ...base, signals: [{ code: "bad code", severity: "LOW" }] }).code,
    "MALFORMED_SIGNAL");
  assert.equal(assessNexusSupraOperation({ ...base, signals: Array(51).fill({ code: "X", severity: "LOW" }) }).code,
    "INVALID_SIGNAL_SET");
});

test("unsupported domains and actions are rejected", () => {
  assert.equal(assessNexusSupraOperation({ ...base, domain: "payments" }).code,
    "UNSUPPORTED_OPERATION");
  assert.equal(assessNexusSupraOperation({ ...base, action: "delete everything" }).code,
    "UNSUPPORTED_OPERATION");
});

test("audit write persists metadata only and pins execution_allowed to zero", async () => {
  let statement = "";
  let values = [];
  const db = {
    prepare(sql) {
      statement = sql;
      return { bind(...args) {
        values = args;
        return { async run() { return { success: true }; } };
      } };
    }
  };
  const assessment = assessNexusSupraOperation(base);
  const result = await recordNexusSupraAssessment(db, assessment);
  assert.deepEqual(result, { ok: true });
  assert.match(statement, /execution_allowed/);
  assert.match(statement, /VALUES \(\?, \?, \?, \?, \?, \?, \?, \?, 0, \?\)/);
  assert.equal(values[3], "ASSESSMENT_COMPLETED");
  assert.equal(values[8], "tenant-1");
});

test("audit failure is returned and never reported as success", async () => {
  const db = { prepare() { throw new Error("offline"); } };
  const result = await recordNexusSupraAssessment(db, assessNexusSupraOperation(base));
  assert.deepEqual(result, { ok: false, code: "AUDIT_WRITE_FAILED" });
});
