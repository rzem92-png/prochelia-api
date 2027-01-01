import test from "node:test";
import assert from "node:assert/strict";
import { NEXUS_AGENT_REGISTRY, getNexusAgentRegistry, getNexusAgentProfile, getNexusAgentsForDomain, evaluateNexusAgentExecution } from "../src/nexus-agent-registry.js";
const IDS = ["NEXUS_SUPRA","ELENA","LABORATOIRE","QUALITE","CONFORMITE","SECURITE","ARCHITECTURE","FINANCE","ANTI_FRAUDE","EXPERIENCE_CLIENT","ACCESSIBILITE","OBSERVABILITE","DEVELOPPEMENT_COMMERCIAL","JURIDIQUE","RISQUES","CONTINUITE"];
test("exactly sixteen stable identities, unique names and advisory-only permissions", () => {
  assert.equal(NEXUS_AGENT_REGISTRY.length, 16);
  assert.deepEqual(getNexusAgentRegistry().map(x => x.id), IDS);
  assert.equal(new Set(NEXUS_AGENT_REGISTRY.map(x => x.name)).size, 16);
  for (const agent of NEXUS_AGENT_REGISTRY) {
    assert.ok(agent.title.length > 4);
    assert.ok(agent.purpose.length > 10);
    assert.deepEqual(agent.tools, []);
    assert.equal(agent.may_execute, false);
    assert.equal(agent.execution_mode, "ADVISORY_ONLY");
  }
});
test("ELENA, LABORATOIRE, QUALITE and CONFORMITE have distinct mandates", () => {
  assert.equal(getNexusAgentProfile("ELENA").role, "trust_and_safeguarding");
  assert.equal(getNexusAgentProfile("LABORATOIRE").role, "research_and_innovation");
  assert.equal(getNexusAgentProfile("QUALITE").role, "quality_assurance");
  assert.equal(getNexusAgentProfile("CONFORMITE").role, "regulatory_compliance");
});
test("every routed plan includes NEXUS SUPRA and QUALITE; regulated domains include CONFORMITE", () => {
  for (const domain of ["clients","services","securite","finance","innovation"]) {
    const ids = getNexusAgentsForDomain(domain);
    assert.ok(ids.includes("NEXUS_SUPRA"));
    assert.ok(ids.includes("QUALITE"));
  }
  for (const domain of ["rgpd","juridique","international","finance","services","clients"]) {
    assert.ok(getNexusAgentsForDomain(domain).includes("CONFORMITE"), domain);
  }
  assert.deepEqual(getNexusAgentsForDomain(""), []);
});
test("unknown agents and malformed actions fail closed", () => {
  assert.equal(evaluateNexusAgentExecution({agentId:"UNKNOWN",action:"READ"}).code, "UNKNOWN_AGENT");
  assert.equal(evaluateNexusAgentExecution({agentId:"ELENA",action:"bad action"}).code, "INVALID_ACTION");
});
test("no agent can execute; sensitive actions explicitly require two human approvals", () => {
  for (const agentId of IDS) {
    const result = evaluateNexusAgentExecution({agentId,action:"READ"});
    assert.equal(result.allowed, false);
    assert.equal(result.code, "EXECUTION_RUNTIME_NOT_INTEGRATED");
  }
  for (const action of ["PAYMENT","REFUND","PRODUCTION_DEPLOY","DATA_EXPORT","LEGAL_COMMITMENT"]) {
    const result = evaluateNexusAgentExecution({agentId:"NEXUS_SUPRA",action});
    assert.equal(result.allowed, false);
    assert.equal(result.approvalRequired, true);
    assert.equal(result.requiredApprovals, 2);
  }
});
