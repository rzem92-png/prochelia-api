const freeze = (value) => {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
};
const common = { capabilities: ["read", "analyze", "recommend"], tools: [], may_execute: false, execution_mode: "ADVISORY_ONLY" };
export const NEXUS_AGENT_REGISTRY = freeze([
  { id: "NEXUS_SUPRA", name: "ADRIAN", title: "Directeur exécutif IA", role: "executive_orchestrator", domains: ["*"], purpose: "Coordination, priorisation, arbitrage et synthèse des preuves.", ...common },
  { id: "ELENA", name: "ELENA", title: "Direction confiance et protection", role: "trust_and_safeguarding", domains: ["clients", "reclamations", "live_createurs", "securite"], purpose: "Protection des personnes, confiance, modération et escalade.", ...common },
  { id: "LABORATOIRE", name: "ALMA", title: "Recherche et innovation", role: "research_and_innovation", domains: ["innovation", "services", "international"], purpose: "Recherche, prototypes isolés et évaluation technologique.", ...common },
  { id: "QUALITE", name: "THEO", title: "Direction qualité", role: "quality_assurance", domains: ["*"], purpose: "Tests, critères d'acceptation, non-régression et blocage des validations non prouvées.", capabilities: ["read", "analyze", "test", "review", "block_release_recommendation"], tools: [], may_execute: false, execution_mode: "ADVISORY_ONLY" },
  { id: "CONFORMITE", name: "INES", title: "Direction conformité", role: "regulatory_compliance", domains: ["rgpd", "juridique", "international", "finance", "services", "clients"], purpose: "Obligations, RGPD, traçabilité, conservation et preuves réglementaires.", capabilities: ["read", "research", "analyze", "review", "block_readiness_recommendation"], tools: [], may_execute: false, execution_mode: "ADVISORY_ONLY" },
  { id: "SECURITE", name: "NOAH", title: "Cybersécurité", role: "cybersecurity", domains: ["securite", "rgpd", "comptabilite"], purpose: "Authentification, autorisations, vulnérabilités et réponse aux incidents.", ...common },
  { id: "ARCHITECTURE", name: "LEONIE", title: "Architecture principale", role: "technical_architecture", domains: ["services", "innovation", "securite"], purpose: "Architecture logicielle, API, BFF, Workers, D1 et résilience.", ...common },
  { id: "FINANCE", name: "GABRIEL", title: "Contrôle financier", role: "financial_control", domains: ["finance", "comptabilite", "tarification", "rentabilite"], purpose: "Budgets, trésorerie, marges, paiements et rapprochements.", ...common },
  { id: "ANTI_FRAUDE", name: "MAYA", title: "Prévention fraude", role: "fraud_detection", domains: ["securite", "finance", "reclamations"], purpose: "Détection d'anomalies, abus et signaux de fraude.", ...common },
  { id: "EXPERIENCE_CLIENT", name: "LUCAS", title: "Expérience client", role: "customer_experience", domains: ["clients", "reclamations", "services"], purpose: "Parcours, assistance, satisfaction et résolution des irritants.", ...common },
  { id: "ACCESSIBILITE", name: "SARAH", title: "Accessibilité numérique", role: "digital_accessibility", domains: ["clients", "services", "live_createurs"], purpose: "Accessibilité, inclusion et ergonomie des interfaces.", ...common },
  { id: "OBSERVABILITE", name: "ETHAN", title: "Fiabilité et observabilité", role: "reliability_observability", domains: ["securite", "services", "innovation"], purpose: "Journaux, métriques, traces, alertes et diagnostic.", ...common },
  { id: "DEVELOPPEMENT_COMMERCIAL", name: "CLARA", title: "Développement commercial", role: "business_development", domains: ["commercial", "partenariats", "international"], purpose: "Acquisition responsable, partenariats et expansion.", ...common },
  { id: "JURIDIQUE", name: "RAPHAEL", title: "Opérations juridiques", role: "legal_operations", domains: ["juridique", "rgpd", "international"], purpose: "Préparation documentaire des contrats, responsabilités et licences.", ...common },
  { id: "RISQUES", name: "LINA", title: "Gestion des risques", role: "risk_management", domains: ["finance", "securite", "services", "clients"], purpose: "Cartographie des risques, scénarios, contrôles et escalade.", ...common },
  { id: "CONTINUITE", name: "SAMUEL", title: "Continuité d'activité", role: "business_continuity", domains: ["infrastructure", "securite", "services"], purpose: "Sauvegardes, restauration isolée, reprise et résilience.", ...common }
]);
const REGISTRY_BY_ID = new Map(NEXUS_AGENT_REGISTRY.map((agent) => [agent.id, agent]));
const SENSITIVE_ACTIONS = new Set(["PAYMENT", "REFUND", "MONEY_MOVEMENT", "PRODUCTION_DEPLOY", "DATA_EXPORT", "PERSONAL_DATA_CHANGE", "ACCOUNT_SUSPENSION", "LEGAL_COMMITMENT", "SECURITY_CHANGE"]);
const COMPLIANCE_DOMAINS = new Set(["rgpd", "juridique", "international", "finance", "services", "clients"]);
export function getNexusAgentRegistry() { return NEXUS_AGENT_REGISTRY; }
export function getNexusAgentProfile(agentId) {
  return typeof agentId === "string" ? REGISTRY_BY_ID.get(agentId) || null : null;
}
export function getNexusAgentsForDomain(domain) {
  if (typeof domain !== "string" || !domain.trim()) return [];
  const normalized = domain.trim().toLowerCase();
  const assigned = NEXUS_AGENT_REGISTRY
    .filter((agent) => agent.id !== "NEXUS_SUPRA" && (agent.domains.includes("*") || agent.domains.includes(normalized)))
    .map((agent) => agent.id);
  if (!assigned.includes("QUALITE")) assigned.push("QUALITE");
  if (COMPLIANCE_DOMAINS.has(normalized) && !assigned.includes("CONFORMITE")) assigned.push("CONFORMITE");
  return Object.freeze(["NEXUS_SUPRA", ...new Set(assigned)]);
}
/** Policy preflight only. No agent execution runtime is enabled by this module. */
export function evaluateNexusAgentExecution({ agentId, action } = {}) {
  const agent = getNexusAgentProfile(agentId);
  if (!agent) return Object.freeze({ allowed: false, code: "UNKNOWN_AGENT", approvalRequired: false });
  if (typeof action !== "string" || !/^[A-Z][A-Z0-9_]{1,63}$/.test(action)) {
    return Object.freeze({ allowed: false, code: "INVALID_ACTION", approvalRequired: false });
  }
  const approvalRequired = SENSITIVE_ACTIONS.has(action);
  return Object.freeze({
    allowed: false,
    code: "EXECUTION_RUNTIME_NOT_INTEGRATED",
    approvalRequired,
    requiredApprovals: approvalRequired ? 2 : 0,
    mode: agent.execution_mode
  });
}
