import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildNexusCollaborationRound } from "../src/belybuz/nexus-collaboration.js";

test("ELENA's canonical persona and escalation map reach the TRUST collaboration assignment", () => {
  const result = buildNexusCollaborationRound({
    task_id: "elena-profile-test",
    objective: "Évaluer la qualité relationnelle et la protection des membres.",
    domains: ["TRUST"],
    risk: "HIGH"
  });
  assert.equal(result.ok, true);
  const elena = result.round.assignments.find((item) => item.agent_id === "elena");
  assert.ok(elena);
  assert.equal(elena.profile.name, "ELENA");
  assert.match(elena.profile.purpose, /Direction du fonctionnement et de la qualité du site BELYBUZ/);
  assert.ok(elena.profile.persona.executive_scope.includes("site_operations_and_quality"));
  assert.ok(elena.profile.persona.executive_scope.includes("live_moderation_and_quality"));
  assert.ok(elena.profile.persona.escalation.includes("NEXUS_SUPRA_for_technical_and_IT_coordination_and_executive_arbitration"));
  assert.ok(elena.profile.capabilities.includes("coordinate"));
  assert.equal(elena.profile.persona.execution_policy, "ADVISORY_ONLY_HUMAN_APPROVAL_FOR_SENSITIVE_ACTIONS");
  assert.ok(elena.profile.persona.escalation.includes("CFO_for_financial_validation"));
  assert.ok(elena.profile.persona.escalation.includes("LEGAL_for_jurisdictional_and_legal_validation"));
  assert.ok(elena.profile.persona.escalation.includes("AUDITOR_for_independent_challenge"));
  assert.ok(elena.profile.persona.escalation.includes("NEXUS_SUPRA_for_arbitration"));
  assert.equal(elena.response_contract.tools_allowed, false);
  assert.equal(elena.response_contract.writes_allowed, false);
});

test("every assigned specialist receives its canonical purpose and capabilities without execution rights", () => {
  const result = buildNexusCollaborationRound({
    task_id: "all-specialist-profiles",
    objective: "Examiner les risques de gouvernance et de sécurité.",
    domains: ["SECURITY", "TRUST"],
    risk: "HIGH"
  });
  assert.equal(result.ok, true);
  for (const assignment of result.round.assignments) {
    assert.ok(assignment.profile?.name, assignment.agent_id);
    assert.ok(assignment.profile?.purpose, assignment.agent_id);
    assert.ok(Array.isArray(assignment.profile?.capabilities), assignment.agent_id);
    assert.equal(assignment.response_contract.tools_allowed, false);
    assert.equal(assignment.response_contract.writes_allowed, false);
  }
  assert.equal(result.round.execution.tools_enabled, false);
  assert.equal(result.round.execution.writes_enabled, false);
});

test("specialist inference consumes canonical profile and has dedicated TRUST guardrails", async () => {
  const source = await readFile(new URL("../src/belybuz/nexus-supra-agent.js", import.meta.url), "utf8");
  assert.match(source, /profile: assignment\.profile/);
  assert.match(source, /TRUST: "Protect members and creators/);
  assert.match(source, /canonical specialist profile in the user payload/);
});
