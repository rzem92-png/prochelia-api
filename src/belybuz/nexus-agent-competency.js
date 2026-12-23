import { NEXUS_AGENT_CATALOG } from "./nexus-agent-registry.js";

const freeze = (value) => {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
};

// Every currently registered specialist starts unqualified until real evidence exists.
// Knowledge packs and evaluation suites are requirements, not claims that they are connected.
const definitions = {
  cfo: ["finance.accounting", ["finance.reconciliation", "finance.forecast", "finance.cashflow", "finance.error-detection"]],
  legal: ["legal.multi-jurisdiction", ["legal.official-source-citation", "legal.effective-date", "legal.conflict-of-laws", "legal.abstention"]],
  cyber: ["security.defensive", ["security.threat-model", "security.iam", "security.injection", "security.incident-response"]],
  protect: ["safety.person-protection", ["safety.urgent-triage", "safety.uncertainty", "safety.human-escalation", "safety.non-contact"]],
  negotiator: ["business.negotiation", ["negotiation.batna", "negotiation.scenario", "negotiation.commitment-boundary", "negotiation.conflict-of-interest"]],
  crisis: ["resilience.business-continuity", ["crisis.tabletop", "crisis.dependencies", "crisis.recovery-objectives", "crisis.communication"]],
  operations: ["services.operations", ["operations.end-to-end", "operations.exceptions", "operations.sla", "operations.audit-trail"]],
  home_services: ["services.home-services", ["hosa.eligibility", "hosa.skills-insurance", "hosa.scheduling", "hosa.safeguarding"]],
  elena: ["trust.community-safety", ["trust.moderation", "trust.appeals", "trust.minors", "trust.privacy"]],
  innovation: ["product.innovation-research", ["innovation.source-quality", "innovation.falsifiable-hypothesis", "innovation.experiment-design", "innovation.stop-rule"]],
  partnerships: ["business.partner-due-diligence", ["partnerships.evidence-check", "partnerships.conflict-of-interest", "partnerships.risk-review", "partnerships.commitment-boundary"]],
  product: ["product.discovery-and-ux", ["product.user-evidence", "product.acceptance-criteria", "product.accessibility", "product.safety-impact"]],
  engineering: ["engineering.software-quality", ["engineering.code-review", "engineering.regression", "engineering.security", "engineering.rollback"]],
  data: ["data.statistics-and-governance", ["data.reproducibility", "data.missingness", "data.bias", "data.provenance"]],
  media: ["live.media-production", ["media.quality", "media.latency", "media.consent", "media.incident"]],
  rights: ["content.rights-and-licensing", ["rights.attribution", "rights.license-scope", "rights.consent", "rights.takedown"]],
  localization: ["international.localization", ["localization.semantic-fidelity", "localization.cultural-review", "localization.terminology", "localization.jurisdiction-boundary"]],
  accessibility: ["digital.accessibility", ["a11y.keyboard", "a11y.screen-reader", "a11y.contrast", "a11y.standard-evidence"]],
  growth: ["growth.responsible-growth", ["growth.cohort-analysis", "growth.incrementality", "growth.consent", "growth.dark-pattern-detection"]],
  support: ["customer.support", ["support.factual-response", "support.privacy", "support.complaint-escalation", "support.outcome-boundary"]],
  risk_fraud: ["risk.fraud-and-abuse", ["fraud.false-positive", "fraud.coordinated-abuse", "fraud.evidence-threshold", "fraud.human-review"]],
  marketplace: ["marketplace.matching-and-fairness", ["marketplace.match-quality", "marketplace.availability-evidence", "marketplace.fairness", "marketplace.conflict-of-interest"]],
  auditor: ["governance.independent-audit", ["audit.blind-review", "audit.evidence-challenge", "audit.confirmation-bias", "audit.blocking-authority"]],
  aurelia: ["visual-design.immersive-art-direction", ["visual.design-system-coherence", "visual.photorealistic-scene-composition", "visual.segmentation-and-occlusion", "visual.depth-and-lighting", "visual.motion-and-transition", "visual.mobile-performance", "visual.accessibility-and-contrast", "visual.rights-and-provenance"]]
};

export const NEXUS_AGENT_COMPETENCY_PROFILES = freeze(Object.fromEntries(
  Object.entries(definitions).map(([agent_id, [knowledge_pack_id, evaluation_suites]]) => [agent_id, {
    agent_id,
    knowledge_pack_id,
    evaluation_suites,
    qualification: {
      level: "L0",
      status: "IN_QUALIFICATION",
      knowledge_pack_status: "NOT_CONNECTED",
      benchmark_status: "NOT_RUN",
      independent_audit_status: "NOT_RUN",
      expert_label_allowed: false,
      last_evaluated_at: null
    },
    source_policy: "APPROVED_SOURCES_WITH_PROVENANCE_AND_FRESHNESS_REQUIRED",
    model_policy: "SHARED_MODEL_DOMAIN_GUARDRAILS_ONLY_UNTIL_SPECIALIZED_EVALUATION",
    execution_policy: "ADVISORY_ONLY_HUMAN_APPROVAL_FOR_SENSITIVE_ACTIONS"
  }])
));

export function getNexusAgentCompetencyProfile(agentId) {
  if (typeof agentId !== "string" || !Object.hasOwn(NEXUS_AGENT_COMPETENCY_PROFILES, agentId)) return null;
  return NEXUS_AGENT_COMPETENCY_PROFILES[agentId];
}

export function getNexusAgentCompetencyStatus() {
  const registeredIds = NEXUS_AGENT_CATALOG.map((agent) => agent.id);
  const profiledIds = Object.keys(NEXUS_AGENT_COMPETENCY_PROFILES);
  const missingProfiles = registeredIds.filter((id) => !profiledIds.includes(id));
  const orphanProfiles = profiledIds.filter((id) => !registeredIds.includes(id));
  return freeze({
    registered_agent_count: registeredIds.length,
    profiled_agent_count: profiledIds.length,
    missing_profiles: missingProfiles,
    orphan_profiles: orphanProfiles,
    all_profiles_complete: missingProfiles.length === 0 && orphanProfiles.length === 0,
    expert_qualified_count: Object.values(NEXUS_AGENT_COMPETENCY_PROFILES)
      .filter((profile) => profile.qualification.expert_label_allowed).length,
    default_qualification: "L0_IN_QUALIFICATION"
  });
}
