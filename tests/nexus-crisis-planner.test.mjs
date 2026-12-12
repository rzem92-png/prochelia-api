import test from "node:test";
import assert from "node:assert/strict";
import { buildNexusCrisisPlan } from "../src/belybuz/nexus-crisis-planner.js";

test("economic shock creates a cash and service continuity response with human review", () => {
  const result = buildNexusCrisisPlan({ event_type: "ECONOMIC_SHOCK", severity: "HIGH", jurisdictions: ["FR", "EU"] });
  assert.equal(result.ok, true);
  assert.equal(result.plan.mode, "ADVISORY_CRISIS_RESPONSE");
  assert.ok(result.plan.specialist_team.includes("CFO"));
  assert.equal(result.plan.escalation_required, true);
  assert.ok(result.plan.response_sequence.some((phase) => phase.phase === "LEGAL_AND_FINANCIAL_REVIEW"));
});

test("geopolitical disruption prioritizes people, local law and safe service continuity", () => {
  const result = buildNexusCrisisPlan({ event_type: "GEOPOLITICAL_DISRUPTION", severity: "CRITICAL", jurisdictions: ["DZ", "INTERNATIONAL"] });
  assert.ok(result.ok);
  const steps = result.plan.response_sequence.flatMap((phase) => phase.steps).join(" ");
  assert.match(steps, /people and service user safety/);
  assert.match(steps, /sanctions and local law|current sanctions and local law/);
  assert.equal(result.plan.execution.production_changes, false);
  assert.equal(result.plan.execution.legal_commitments, false);
});

test("payment and cyber incidents include idempotency, ledger and evidence safeguards", () => {
  const payment = buildNexusCrisisPlan({ event_type: "PAYMENT_OUTAGE", severity: "HIGH", jurisdictions: ["FR"] });
  const cyber = buildNexusCrisisPlan({ event_type: "CYBER_INCIDENT", severity: "CRITICAL", jurisdictions: ["EU"] });
  assert.ok(payment.plan.response_sequence.flatMap((phase) => phase.steps).some((step) => step.includes("idempotency")));
  assert.ok(payment.plan.response_sequence.flatMap((phase) => phase.steps).some((step) => step.includes("ledger")));
  assert.ok(cyber.plan.response_sequence.flatMap((phase) => phase.steps).some((step) => step.includes("forensic evidence")));
});

test("unknown event, severity and jurisdiction fail closed", () => {
  assert.equal(buildNexusCrisisPlan({ event_type: "WAR_MODE", severity: "CRITICAL", jurisdictions: ["FR"] }).code, "UNKNOWN_CRISIS_EVENT");
  assert.equal(buildNexusCrisisPlan({ event_type: "ECONOMIC_SHOCK", severity: "PANIC", jurisdictions: ["FR"] }).code, "INVALID_CRISIS_SEVERITY");
  assert.equal(buildNexusCrisisPlan({ event_type: "ECONOMIC_SHOCK", severity: "HIGH", jurisdictions: ["XX"] }).code, "INVALID_CRISIS_JURISDICTIONS");
});

test("all crisis plans remain advisory and prohibit automatic legal, financial or production actions", () => {
  for (const event_type of ["ECONOMIC_SHOCK", "PAYMENT_OUTAGE", "CYBER_INCIDENT", "GEOPOLITICAL_DISRUPTION", "REGULATORY_CHANGE", "REGIONAL_OUTAGE"]) {
    const result = buildNexusCrisisPlan({ event_type, severity: "CRITICAL", jurisdictions: ["FR"] });
    assert.equal(result.ok, true);
    assert.deepEqual(result.plan.execution, {
      automated_external_actions: false,
      financial_actions: false,
      legal_commitments: false,
      production_changes: false,
      safety_decisions_without_human: false
    });
  }
});
