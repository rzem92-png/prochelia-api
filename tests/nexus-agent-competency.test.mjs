import test from "node:test";
import assert from "node:assert/strict";
import { NEXUS_AGENT_CATALOG } from "../src/belybuz/nexus-agent-registry.js";
import { buildNexusCollaborationRound } from "../src/belybuz/nexus-collaboration.js";
import {
  NEXUS_AGENT_COMPETENCY_PROFILES,
  getNexusAgentCompetencyProfile,
  getNexusAgentCompetencyStatus
} from "../src/belybuz/nexus-agent-competency.js";

test("every registered specialist has exactly one domain competency dossier", () => {
  const status = getNexusAgentCompetencyStatus();
  assert.equal(status.all_profiles_complete, true);
  assert.deepEqual(status.missing_profiles, []);
  assert.deepEqual(status.orphan_profiles, []);
  assert.equal(status.profiled_agent_count, NEXUS_AGENT_CATALOG.length);
  assert.equal(new Set(NEXUS_AGENT_CATALOG.map((agent) => agent.id)).size, NEXUS_AGENT_CATALOG.length);
});

test("no specialist is labelled expert before a knowledge pack, benchmark and independent audit exist", () => {
  assert.equal(getNexusAgentCompetencyStatus().expert_qualified_count, 0);
  for (const agent of NEXUS_AGENT_CATALOG) {
    const profile = getNexusAgentCompetencyProfile(agent.id);
    assert.ok(profile, agent.id);
    assert.equal(profile.qualification.level, "L0");
    assert.equal(profile.qualification.status, "IN_QUALIFICATION");
    assert.equal(profile.qualification.knowledge_pack_status, "NOT_CONNECTED");
    assert.equal(profile.qualification.benchmark_status, "NOT_RUN");
    assert.equal(profile.qualification.independent_audit_status, "NOT_RUN");
    assert.equal(profile.qualification.expert_label_allowed, false);
    assert.equal(profile.model_policy, "SHARED_MODEL_DOMAIN_GUARDRAILS_ONLY_UNTIL_SPECIALIZED_EVALUATION");
    assert.equal(profile.execution_policy, "ADVISORY_ONLY_HUMAN_APPROVAL_FOR_SENSITIVE_ACTIONS");
  }
});

test("each competency dossier defines a knowledge pack and at least four domain-specific evaluation suites", () => {
  for (const profile of Object.values(NEXUS_AGENT_COMPETENCY_PROFILES)) {
    assert.match(profile.knowledge_pack_id, /^[a-z0-9.-]+$/);
    assert.ok(profile.evaluation_suites.length >= 4, profile.agent_id);
    assert.equal(new Set(profile.evaluation_suites).size, profile.evaluation_suites.length);
    assert.ok(profile.evaluation_suites.every((suite) => suite.split(".").length === 2 && suite.split(".").every((part) => /^[a-z0-9-]+$/.test(part))), profile.agent_id);
  }
});

test("unknown and unregistered proposed roles are not silently treated as operational agents", () => {
  assert.equal(getNexusAgentCompetencyProfile("unknown"), null);
  assert.equal(getNexusAgentCompetencyProfile("constructor"), null);
  assert.equal(getNexusAgentCompetencyProfile("__proto__"), null);
  assert.equal(getNexusAgentCompetencyProfile("orbit_discovery"), null);
  assert.equal(getNexusAgentCompetencyProfile("nova_trend_lab"), null);
});

test("collaboration rounds disclose qualification and keep expert status gated", () => {
  const result = buildNexusCollaborationRound({
    task_id: "competency-check-1",
    objective: "Évaluer la robustesse du parcours de recommandation",
    domains: ["ENGINEERING", "DATA"],
    risk: "MEDIUM"
  });
  assert.equal(result.ok, true);
  assert.equal(result.round.qualification_policy.minimum_expert_level, "L3");
  assert.equal(result.round.qualification_policy.current_default, "L0_IN_QUALIFICATION");
  for (const assignment of result.round.assignments) {
    assert.equal(assignment.competency.qualification.expert_label_allowed, false);
    assert.equal(assignment.competency.qualification.status, "IN_QUALIFICATION");
    assert.match(assignment.instruction, /do not claim expert certification/i);
  }
});


test("AURELIA is registered as a governed visual-design specialist, not an expert", () => {
  const agent = NEXUS_AGENT_CATALOG.find((item) => item.id === "aurelia");
  assert.ok(agent);
  assert.equal(agent.name, "AURÉLIA");
  assert.equal(agent.domain, "VISUAL_DESIGN");
  assert.equal(agent.may_execute, false);
  assert.deepEqual(agent.tools, []);
  const profile = getNexusAgentCompetencyProfile("aurelia");
  assert.equal(profile.qualification.level, "L0");
  assert.equal(profile.qualification.status, "IN_QUALIFICATION");
  assert.equal(profile.qualification.expert_label_allowed, false);
  assert.ok(profile.evaluation_suites.includes("visual.photorealistic-scene-composition"));
  assert.ok(profile.evaluation_suites.includes("visual.mobile-performance"));
});
