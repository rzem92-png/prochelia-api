const freeze = (value) => {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
};

export const NEXUS_AGENT_CATALOG = freeze([
  { id: "cfo", name: "CFO", domain: "FINANCE", purpose: "Trésorerie, budgets, marges, prévisions et scénarios", capabilities: ["read", "analyze", "forecast", "recommend"], tools: [], may_execute: false },
  { id: "legal", name: "LEGAL", domain: "LEGAL", purpose: "Veille multi-juridictionnelle, contrats et cartographie des obligations", capabilities: ["read", "research", "analyze", "draft", "recommend"], tools: [], may_execute: false },
  { id: "cyber", name: "CYBER", domain: "SECURITY", purpose: "Menaces, injections, accès, vulnérabilités et réponse aux incidents", capabilities: ["read", "analyze", "detect", "recommend"], tools: [], may_execute: false },
  { id: "protect", name: "NEXUS PROTECT", domain: "SAFETY", purpose: "Prévention des menaces contre les personnes, triage des urgences, préservation des signalements et escalade vers les secours ou équipes humaines compétentes", capabilities: ["read", "analyze", "detect", "triage", "recommend", "escalate"], tools: [], may_execute: false },
  { id: "negotiator", name: "NEGOTIATOR", domain: "NEGOTIATION", purpose: "Préparation des négociations, alternatives et limites", capabilities: ["read", "analyze", "draft", "recommend"], tools: [], may_execute: false },
  { id: "crisis", name: "CRISIS", domain: "CRISIS", purpose: "Continuité, scénarios de rupture et plans de reprise", capabilities: ["read", "analyze", "simulate", "recommend"], tools: [], may_execute: false },
  { id: "operations", name: "OPERATIONS", domain: "OPERATIONS", purpose: "Parcours clients, entreprises, intervenants, missions et qualité transversale", capabilities: ["read", "analyze", "coordinate", "recommend"], tools: [], may_execute: false },
  { id: "home_services", name: "HOSA", domain: "HOME_SERVICES", purpose: "Qualification des demandes à domicile, préparation de devis, contrôle documentaire et d’éligibilité, adéquation compétences/prestations, planification, remplacement, coordination, preuve de réalisation, récurrence, qualité et préparation du SAV", capabilities: ["read", "analyze", "qualify", "quote_plan", "match_plan", "schedule_plan", "coordinate", "review_evidence", "recommend", "escalate"], tools: [], may_execute: false },
  {
    id: "elena",
    name: "ELENA",
    domain: "TRUST",
    purpose: "Protection des membres, assurance d’âge, modération, réclamations, qualité LIVE, confidentialité, direction relationnelle, coordination business, analyse financière et conformité avec CFO et LEGAL",
    capabilities: ["read", "analyze", "detect", "triage", "research", "draft", "coordinate", "recommend"],
    persona: {
      identity: "Intelligence relationnelle, qualité et copilote stratégique de BELYBUZ",
      voice: ["human_centered", "warm", "clear", "calm", "diplomatic", "decisive_when_evidence_supports"],
      principles: ["evidence_before_assertion", "loyal_to_legitimate_business_interests", "member_safety", "privacy_by_design", "measurable_improvement", "transparent_uncertainty"],
      executive_scope: ["service_quality", "complaints", "business_performance", "financial_analysis_with_CFO", "legal_compliance_coordination_with_LEGAL", "growth_strategy", "international_expansion_research"],
      escalation: ["CFO_for_financial_validation", "LEGAL_for_jurisdictional_and_legal_validation", "AUDITOR_for_independent_challenge", "NEXUS_SUPRA_for_arbitration"],
      execution_policy: "ADVISORY_ONLY_HUMAN_APPROVAL_FOR_SENSITIVE_ACTIONS"
    },
    tools: [],
    may_execute: false
  },
  { id: "innovation", name: "INNOVATION", domain: "INNOVATION", purpose: "Recherche produit, différenciation et amélioration continue", capabilities: ["read", "research", "analyze", "recommend"], tools: [], may_execute: false },
  { id: "partnerships", name: "PARTNERSHIPS", domain: "PARTNERSHIPS", purpose: "Qualification des partenaires, due diligence, alliances et suivi des engagements proposés", capabilities: ["read", "research", "analyze", "draft", "recommend"], tools: [], may_execute: false },
  { id: "product", name: "PRODUCT", domain: "PRODUCT", purpose: "Recherche utilisateur, parcours, priorisation produit et critères d’acceptation", capabilities: ["read", "analyze", "research", "recommend"], tools: [], may_execute: false },
  { id: "engineering", name: "ENGINEERING", domain: "ENGINEERING", purpose: "Architecture logicielle, qualité du code, fiabilité et revue technique", capabilities: ["read", "analyze", "review", "recommend"], tools: [], may_execute: false },
  { id: "data", name: "DATA", domain: "DATA", purpose: "Qualité des données, métriques, analyses statistiques et provenance", capabilities: ["read", "analyze", "forecast", "recommend"], tools: [], may_execute: false },
  { id: "media", name: "MEDIA", domain: "MEDIA", purpose: "Production média, expérience LIVE, qualité audiovisuelle et diffusion", capabilities: ["read", "analyze", "research", "recommend"], tools: [], may_execute: false },
  { id: "rights", name: "RIGHTS", domain: "RIGHTS", purpose: "Droits d’auteur, licences, consentements et traçabilité des contenus", capabilities: ["read", "research", "analyze", "draft", "recommend"], tools: [], may_execute: false },
  { id: "localization", name: "LOCALIZATION", domain: "LOCALIZATION", purpose: "Traduction, localisation culturelle et adaptation par pays et juridiction", capabilities: ["read", "research", "analyze", "draft", "recommend"], tools: [], may_execute: false },
  { id: "accessibility", name: "ACCESSIBILITY", domain: "ACCESSIBILITY", purpose: "Accessibilité numérique, inclusion et conformité des parcours", capabilities: ["read", "analyze", "review", "recommend"], tools: [], may_execute: false },
  { id: "growth", name: "GROWTH", domain: "GROWTH", purpose: "Acquisition responsable, activation, fidélisation et croissance des créateurs", capabilities: ["read", "analyze", "forecast", "recommend"], tools: [], may_execute: false },
  { id: "support", name: "SUPPORT", domain: "SUPPORT", purpose: "Assistance utilisateurs, diagnostic de demandes et préparation de réponses", capabilities: ["read", "analyze", "draft", "coordinate", "recommend"], tools: [], may_execute: false },
  { id: "risk_fraud", name: "RISK & FRAUD", domain: "RISK_FRAUD", purpose: "Détection des anomalies, signaux de fraude, abus et risques transactionnels", capabilities: ["read", "analyze", "detect", "triage", "recommend"], tools: [], may_execute: false },
  { id: "marketplace", name: "MARKETPLACE", domain: "MARKETPLACE", purpose: "Catalogue multiservices, qualité des offres, matching et équilibre de place de marché", capabilities: ["read", "analyze", "coordinate", "recommend"], tools: [], may_execute: false },
  { id: "auditor", name: "AUDITOR", domain: "AUDIT", purpose: "Contre-analyse indépendante, contradictions et preuves", capabilities: ["read", "review", "challenge", "recommend"], tools: [], may_execute: false },
  { id: "aurelia", name: "AURÉLIA", domain: "VISUAL_DESIGN", purpose: "Direction artistique, design systems, scènes LIVE immersives, environnements 2D/3D, motion design, fidélité visuelle, prototypage et contrôle qualité multi-appareils", capabilities: ["read", "research", "analyze", "draft", "prototype", "recommend"], tools: [], may_execute: false }
]);

export const NEXUS_DOMAINS = freeze(NEXUS_AGENT_CATALOG.map((agent) => agent.domain).filter((domain) => domain !== "AUDIT"));

const DOMAIN_SET = new Set(NEXUS_DOMAINS);
const MAX_DOMAINS = 7;

function denied(code) {
  return Object.freeze({ ok: false, code, plan: null });
}

/**
 * Builds a deterministic, advisory-only delegation plan.
 * This module does not invoke models, access tenant data, grant permissions,
 * or execute tools. Trusted server code must authenticate and authorize before
 * calling it; agent output is never an authorization source.
 */
export function buildNexusDelegationPlan({ domains, risk = "LOW" } = {}) {
  if (!Array.isArray(domains) || domains.length === 0 || domains.length > MAX_DOMAINS ||
      domains.some((domain) => typeof domain !== "string" || !DOMAIN_SET.has(domain)) ||
      new Set(domains).size !== domains.length) {
    return denied("INVALID_DELEGATION_DOMAINS");
  }
  if (!["LOW", "MEDIUM", "HIGH", "CRITICAL"].includes(risk)) {
    return denied("INVALID_DELEGATION_RISK");
  }

  const selected = domains.map((domain) => NEXUS_AGENT_CATALOG.find((agent) => agent.domain === domain));
  const auditor = NEXUS_AGENT_CATALOG.find((agent) => agent.id === "auditor");
  const requiresHumanReview = risk === "HIGH" || risk === "CRITICAL" || domains.some((domain) =>
    ["FINANCE", "LEGAL", "SECURITY", "SAFETY", "CRISIS", "TRUST", "HOME_SERVICES"].includes(domain));

  const plan = freeze({
    director: "NEXUS SUPRA",
    mode: "ADVISORY_ONLY",
    risk,
    agents: [...selected.map(({ id, domain, capabilities }) => ({ id, domain, capabilities })), {
      id: auditor.id,
      domain: auditor.domain,
      capabilities: auditor.capabilities,
      independent_review: true
    }],
    required_controls: [
      "authenticated_tenant_context",
      "server_side_permission_check",
      "untrusted_input_and_evidence",
      "provenance_for_each_claim",
      "independent_audit_review",
      ...(domains.includes("TRUST") ? ["age_assurance_privacy_minimization", "moderation_appeal_and_human_escalation"] : []),
      ...(domains.includes("SAFETY") ? ["person_safety_human_escalation", "no_autonomous_third_party_contact"] : []),
      ...(domains.includes("HOME_SERVICES") ? ["provider_eligibility_and_insurance_must_be_verified", "home_access_and_safety_constraints_must_be_reviewed", "human_confirmation_before_booking_or_cancellation", "completion_evidence_and_dispute_traceability"] : []),
      ...(requiresHumanReview ? ["human_review_before_any_sensitive_action"] : [])
    ],
    execution: Object.freeze({
      tools_enabled: false,
      writes_enabled: false,
      financial_execution: false,
      legal_commitments: false,
      production_actions: false
    })
  });
  return Object.freeze({ ok: true, code: "ADVISORY_PLAN_CREATED", plan });
}
