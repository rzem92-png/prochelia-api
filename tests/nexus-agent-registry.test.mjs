import test from "node:test";
import assert from "node:assert/strict";
import { buildNexusDelegationPlan, NEXUS_AGENT_CATALOG } from "../src/belybuz/nexus-agent-registry.js";

test("catalog defines the specialist team with no execution authority", () => {
  assert.equal(NEXUS_AGENT_CATALOG.length, 23);
  assert.equal(new Set(NEXUS_AGENT_CATALOG.map((agent) => agent.id)).size, 23);
  assert.ok(NEXUS_AGENT_CATALOG.every((agent) => agent.tools.length === 0 && agent.may_execute === false));
  assert.ok(Object.isFrozen(NEXUS_AGENT_CATALOG));
});

test("delegation routes only explicit known domains and always includes independent auditor", () => {
  const result = buildNexusDelegationPlan({ domains: ["FINANCE", "OPERATIONS"] });
  assert.equal(result.ok, true);
  assert.deepEqual(result.plan.agents.map((agent) => agent.id), ["cfo", "operations", "auditor"]);
  assert.equal(result.plan.agents.at(-1).independent_review, true);
  assert.equal(result.plan.mode, "ADVISORY_ONLY");
});

test("sensitive domains and high risk require human review", () => {
  for (const input of [
    { domains: ["FINANCE"] },
    { domains: ["LEGAL"] },
    { domains: ["SECURITY"] },
    { domains: ["OPERATIONS"], risk: "HIGH" },
    { domains: ["CRISIS"], risk: "CRITICAL" }
  ]) {
    const result = buildNexusDelegationPlan(input);
    assert.equal(result.ok, true);
    assert.ok(result.plan.required_controls.includes("human_review_before_any_sensitive_action"));
  }
});

test("unknown, duplicate, empty and oversized domain lists fail closed", () => {
  for (const domains of [undefined, [], ["ROOT"], ["FINANCE", "FINANCE"], ["FINANCE", "LEGAL", "SECURITY", "NEGOTIATION", "CRISIS", "OPERATIONS", "INNOVATION", "AUDIT"]]) {
    assert.equal(buildNexusDelegationPlan({ domains }).code, "INVALID_DELEGATION_DOMAINS");
  }
  assert.equal(buildNexusDelegationPlan({ domains: ["FINANCE"], risk: "UNBOUNDED" }).code, "INVALID_DELEGATION_RISK");
});

test("plans never grant tools, writes, payments, legal commitments or production actions", () => {
  const result = buildNexusDelegationPlan({ domains: ["FINANCE", "LEGAL", "NEGOTIATION"], risk: "CRITICAL" });
  assert.deepEqual(result.plan.execution, {
    tools_enabled: false,
    writes_enabled: false,
    financial_execution: false,
    legal_commitments: false,
    production_actions: false
  });
  assert.ok(Object.isFrozen(result.plan));
  assert.ok(Object.isFrozen(result.plan.agents));
});

test("ELENA is the governed trust and LIVE quality specialist under NEXUS SUPRA", () => {
  const elena = NEXUS_AGENT_CATALOG.find((agent) => agent.id === "elena");
  assert.ok(elena);
  assert.equal(elena.domain, "TRUST");
  assert.match(elena.purpose, /assurance d’âge.*modération.*réclamations.*qualité LIVE/);
  assert.deepEqual(elena.tools, []);
  assert.equal(elena.may_execute, false);
  const plan = buildNexusDelegationPlan({ domains: ["TRUST", "OPERATIONS"] });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.plan.agents.map((agent) => agent.id), ["elena", "operations", "auditor"]);
  assert.ok(plan.plan.required_controls.includes("age_assurance_privacy_minimization"));
  assert.ok(plan.plan.required_controls.includes("moderation_appeal_and_human_escalation"));
  assert.ok(plan.plan.required_controls.includes("human_review_before_any_sensitive_action"));
  assert.equal(plan.plan.execution.writes_enabled, false);
});


test("NEXUS PROTECT is a non-coercive human-escalation safety specialist", () => {
  const protect = NEXUS_AGENT_CATALOG.find((agent) => agent.id === "protect");
  assert.ok(protect);
  assert.equal(protect.domain, "SAFETY");
  assert.match(protect.purpose, /Prévention des menaces contre les personnes.*escalade/);
  assert.ok(protect.capabilities.includes("escalate"));
  assert.deepEqual(protect.tools, []);
  assert.equal(protect.may_execute, false);
  const plan = buildNexusDelegationPlan({ domains: ["TRUST", "SAFETY"] });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.plan.agents.map((agent) => agent.id), ["elena", "protect", "auditor"]);
  assert.ok(plan.plan.required_controls.includes("human_review_before_any_sensitive_action"));
  assert.ok(plan.plan.required_controls.includes("person_safety_human_escalation"));
  assert.ok(plan.plan.required_controls.includes("no_autonomous_third_party_contact"));
  assert.equal(plan.plan.execution.writes_enabled, false);
  assert.equal(plan.plan.execution.production_actions, false);
});


test("catalog exposes the full cross-functional BELYBUZ specialist team without execution rights", () => {
  const expected = [
    "cfo", "legal", "cyber", "protect", "negotiator", "crisis", "operations",
    "hosa", "elena", "innovation", "partnerships", "product", "engineering", "data",
    "media", "rights", "localization", "accessibility", "growth", "support",
    "risk_fraud", "marketplace", "auditor"
  ];
  assert.deepEqual(NEXUS_AGENT_CATALOG.map((agent) => agent.id), expected);
  assert.ok(NEXUS_AGENT_CATALOG.every((agent) =>
    agent.tools.length === 0 && agent.may_execute === false &&
    Array.isArray(agent.capabilities) && agent.capabilities.length > 0
  ));
  assert.equal(new Set(NEXUS_AGENT_CATALOG.map((agent) => agent.domain)).size, 23);
  for (const domain of [
    "PARTNERSHIPS", "PRODUCT", "ENGINEERING", "DATA", "MEDIA", "RIGHTS",
    "LOCALIZATION", "ACCESSIBILITY", "GROWTH", "SUPPORT", "RISK_FRAUD", "MARKETPLACE", "HOME_SERVICES"
  ]) {
    const plan = buildNexusDelegationPlan({ domains: [domain] });
    assert.equal(plan.ok, true, domain);
    assert.equal(plan.plan.execution.tools_enabled, false);
    assert.equal(plan.plan.execution.writes_enabled, false);
    assert.equal(plan.plan.execution.production_actions, false);
  }
});


test("HOSA is the dedicated advisory specialist for home-services operations", () => {
  const hosa = NEXUS_AGENT_CATALOG.find((agent) => agent.id === "hosa");
  assert.ok(hosa);
  assert.equal(hosa.domain, "HOME_SERVICES");
  assert.match(hosa.purpose, /services à domicile.*devis.*intervenants.*visites/);
  assert.ok(hosa.capabilities.includes("coordinate"));
  assert.deepEqual(hosa.tools, []);
  assert.equal(hosa.may_execute, false);
  const plan = buildNexusDelegationPlan({ domains: ["HOME_SERVICES"] });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.plan.agents.map((agent) => agent.id), ["hosa", "auditor"]);
  for (const control of [
    "home_service_provider_credential_verification",
    "customer_consent_and_data_minimization",
    "home_visit_safeguarding_escalation",
    "dispute_human_review"
  ]) assert.ok(plan.plan.required_controls.includes(control), control);
  assert.equal(plan.plan.execution.writes_enabled, false);
  assert.equal(plan.plan.execution.production_actions, false);
});
