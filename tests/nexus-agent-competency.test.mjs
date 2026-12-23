import test from "node:test";
import assert from "node:assert/strict";
import { NEXUS_AGENT_CATALOG } from "../src/belybuz/nexus-agent-registry.js";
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
    assert.ok(profile.evaluation_suites.every((suite) => suite.startsWith(profile.knowledge_pack_id.split(".")[0] + ".") ||
      suite.startsWith("a11y.") || suite.startsWith("hosa.") || suite.startsWith("trust.") ||
      suite.startsWith("safety.") || suite.startsWith("fraud.") || suite.startsWith("audit.")), profile.agent_id);
  }
});

test("unknown and unregistered proposed roles are not silently treated as operational agents", () => {
  assert.equal(getNexusAgentCompetencyProfile("unknown"), null);
  assert.equal(getNexusAgentCompetencyProfile("orbit_discovery"), null);
  assert.equal(getNexusAgentCompetencyProfile("nova_trend_lab"), null);
});
