import test from "node:test";
import assert from "node:assert/strict";
import {
  NEXUS_AGENT_CATALOG,
  NEXUS_DOMAINS,
  buildNexusDelegationPlan
} from "../src/belybuz/nexus-agent-registry.js";

test("catalog contains 23 uniquely identified and uniquely scoped specialists", () => {
  assert.equal(NEXUS_AGENT_CATALOG.length, 23);
  assert.equal(new Set(NEXUS_AGENT_CATALOG.map((agent) => agent.id)).size, 23);
  assert.equal(new Set(NEXUS_AGENT_CATALOG.map((agent) => agent.domain)).size, 23);
  assert.equal(NEXUS_DOMAINS.length, 22);
});

test("all specialists are advisory-only with no external tools or execution rights", () => {
  for (const agent of NEXUS_AGENT_CATALOG) {
    assert.deepEqual(agent.tools, [], agent.id);
    assert.equal(agent.may_execute, false, agent.id);
    assert.ok(Array.isArray(agent.capabilities), agent.id);
  }
  assert.equal(Object.isFrozen(NEXUS_AGENT_CATALOG), true);
  assert.equal(Object.isFrozen(NEXUS_AGENT_CATALOG[0].capabilities), true);
});

test("delegation plan adds independent audit and mandatory human review for sensitive domains", () => {
  const result = buildNexusDelegationPlan({ domains: ["FINANCE", "TRUST"], risk: "HIGH" });
  assert.equal(result.ok, true);
  assert.equal(result.plan.director, "NEXUS SUPRA");
  assert.equal(result.plan.mode, "ADVISORY_ONLY");
  assert.equal(result.plan.agents.at(-1).id, "auditor");
  assert.equal(result.plan.agents.at(-1).independent_review, true);
  assert.ok(result.plan.required_controls.includes("human_review_before_any_sensitive_action"));
  assert.ok(result.plan.required_controls.includes("age_assurance_privacy_minimization"));
  assert.deepEqual(result.plan.execution, {
    tools_enabled: false,
    writes_enabled: false,
    financial_execution: false,
    legal_commitments: false,
    production_actions: false
  });
});

test("invalid, duplicate, excessive or unsupported delegation requests fail closed", () => {
  for (const input of [
    {},
    { domains: [] },
    { domains: ["FINANCE", "FINANCE"] },
    { domains: ["NOT_A_DOMAIN"] },
    { domains: ["FINANCE"], risk: "UNBOUNDED" },
    { domains: NEXUS_DOMAINS.slice(0, 8) }
  ]) {
    const result = buildNexusDelegationPlan(input);
    assert.equal(result.ok, false);
    assert.equal(result.plan, null);
  }
});

test("home services and safety domains require explicit human controls", () => {
  const home = buildNexusDelegationPlan({ domains: ["HOME_SERVICES"] });
  const safety = buildNexusDelegationPlan({ domains: ["SAFETY"] });
  assert.ok(home.plan.required_controls.includes("human_review_before_any_sensitive_action"));
  assert.ok(home.plan.required_controls.includes("human_confirmation_before_booking_or_cancellation"));
  assert.ok(safety.plan.required_controls.includes("person_safety_human_escalation"));
  assert.ok(safety.plan.required_controls.includes("no_autonomous_third_party_contact"));
});
