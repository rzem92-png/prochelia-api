// Governed tool policy for BELYBUZ agents.
// This module is deliberately policy-only: it does not invoke external tools.
const TOOL_POLICIES = Object.freeze({
  github_read: { risk: "LOW", mutating: false, agents: ["NEXUS_SUPRA","SECURITE","ARCHITECTURE","QUALITE","OBSERVABILITE","CONTINUITE","LABORATOIRE"] },
  cloudflare_read: { risk: "LOW", mutating: false, agents: ["NEXUS_SUPRA","SECURITE","ARCHITECTURE","OBSERVABILITE","CONTINUITE"] },
  analytics_read: { risk: "LOW", mutating: false, agents: ["NEXUS_SUPRA","LABORATOIRE","FINANCE","QUALITE","EXPERIENCE_CLIENT","DEVELOPPEMENT_COMMERCIAL","RISQUES"] },
  partner_crm_read: { risk: "LOW", mutating: false, agents: ["NEXUS_SUPRA","DEVELOPPEMENT_COMMERCIAL","JURIDIQUE","FINANCE","CONFORMITE"] },
  live_safety_read: { risk: "LOW", mutating: false, agents: ["NEXUS_SUPRA","ELENA","ANTI_FRAUDE","CONFORMITE","RISQUES"] },
  draft_internal: { risk: "LOW", mutating: false, agents: ["NEXUS_SUPRA","ELENA","LABORATOIRE","QUALITE","CONFORMITE","SECURITE","ARCHITECTURE","FINANCE","ANTI_FRAUDE","EXPERIENCE_CLIENT","ACCESSIBILITE","OBSERVABILITE","DEVELOPPEMENT_COMMERCIAL","JURIDIQUE","RISQUES","CONTINUITE"] },
  github_write: { risk: "HIGH", mutating: true, approval: "FOUNDER" },
  cloudflare_write: { risk: "CRITICAL", mutating: true, approval: "FOUNDER" },
  live_moderation_action: { risk: "HIGH", mutating: true, approval: "HUMAN_REVIEW" },
  partner_external_contact: { risk: "HIGH", mutating: true, approval: "FOUNDER" },
  contract_commitment: { risk: "CRITICAL", mutating: true, approval: "FOUNDER_AND_LEGAL" },
  payment_or_refund: { risk: "CRITICAL", mutating: true, approval: "FOUNDER_AND_FINANCE" },
  production_deploy: { risk: "CRITICAL", mutating: true, approval: "FOUNDER_AND_RELEASE_GATE" }
});

const AGENT_IDS = new Set([
  "NEXUS_SUPRA","ELENA","LABORATOIRE","QUALITE","CONFORMITE","SECURITE","ARCHITECTURE",
  "FINANCE","ANTI_FRAUDE","EXPERIENCE_CLIENT","ACCESSIBILITE","OBSERVABILITE",
  "DEVELOPPEMENT_COMMERCIAL","JURIDIQUE","RISQUES","CONTINUITE"
]);

const APPROVALS = new Set(["FOUNDER","HUMAN_REVIEW","FOUNDER_AND_LEGAL","FOUNDER_AND_FINANCE","FOUNDER_AND_RELEASE_GATE"]);

export function getAgentToolPolicy(toolId) {
  if (typeof toolId !== "string" || !Object.hasOwn(TOOL_POLICIES, toolId)) return null;
  const policy = TOOL_POLICIES[toolId];
  return { toolId, ...policy, agents: [...(policy.agents || [])] };
}

export function evaluateAgentToolRequest({ agentId, toolId, approval }) {
  if (!AGENT_IDS.has(agentId)) return { allowed: false, reason: "UNKNOWN_AGENT", approvalRequired: true };
  const policy = getAgentToolPolicy(toolId);
  if (!policy) return { allowed: false, reason: "TOOL_NOT_REGISTERED", approvalRequired: true };
  if (policy.agents && !policy.agents.includes(agentId)) {
    return { allowed: false, reason: "AGENT_OUT_OF_SCOPE", approvalRequired: true, risk: policy.risk };
  }
  if (!policy.mutating) return { allowed: true, reason: "READ_ONLY_POLICY_ALLOWED", approvalRequired: false, risk: policy.risk };
  const approved = approval && approval.status === "approved" &&
    approval.approvalType === policy.approval &&
    typeof approval.approvalId === "string" && approval.approvalId.length >= 8;
  return {
    allowed: false,
    reason: approved ? "MUTATING_ADAPTER_NOT_IMPLEMENTED" : "EXPLICIT_APPROVAL_REQUIRED",
    approvalRequired: true,
    approvalType: policy.approval,
    risk: policy.risk
  };
}

export function listAgentToolPolicies() {
  return Object.keys(TOOL_POLICIES).map(getAgentToolPolicy);
}
