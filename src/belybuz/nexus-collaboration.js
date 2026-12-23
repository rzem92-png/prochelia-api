import { NEXUS_AGENT_CATALOG, buildNexusDelegationPlan } from "./nexus-agent-registry.js";
import { getNexusAgentCompetencyProfile } from "./nexus-agent-competency.js";
import { containsSensitiveInput } from "./nexus-supra-input-guard.js";

const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const MAX_OBJECTIVE_CHARS = 1200;
const MAX_REPORTS = 8;
const MAX_CLAIMS = 20;
const MAX_REPORT_CHARS = 6000;
const ALLOWED_REPORT_KEYS = new Set(["agent_id", "summary", "claims", "assumptions", "risks", "recommendations", "confidence", "review_status", "challenges"]);

function fail(code) {
  return Object.freeze({ ok: false, code, result: null });
}

function cleanText(value, min, max) {
  return typeof value === "string" && value.trim().length >= min && value.trim().length <= max;
}

function safeJson(value) {
  try {
    const encoded = JSON.stringify(value);
    return typeof encoded === "string" && new TextEncoder().encode(encoded).byteLength <= MAX_REPORT_CHARS;
  } catch {
    return false;
  }
}

/**
 * Builds a bounded collaboration round. This is a task contract, not an
 * autonomous model invocation or a grant of permissions to specialist agents.
 */
export function buildNexusCollaborationRound({ task_id, objective, domains, risk = "LOW" } = {}) {
  if (!ID.test(task_id || "") || ["__proto__", "constructor", "prototype"].includes(task_id) || !cleanText(objective, 12, MAX_OBJECTIVE_CHARS)) {
    return fail("INVALID_COLLABORATION_TASK");
  }
  if (containsSensitiveInput(objective)) return fail("SENSITIVE_COLLABORATION_INPUT");
  const delegation = buildNexusDelegationPlan({ domains, risk });
  if (!delegation.ok) return fail(delegation.code);

  const agents = delegation.plan.agents.map((assignment, index) => {
    const specialist = NEXUS_AGENT_CATALOG.find((item) => item.id === assignment.id);
    const competency = getNexusAgentCompetencyProfile(assignment.id);
    return Object.freeze({
      sequence: index + 1,
      agent_id: assignment.id,
      domain: assignment.domain,
      role: assignment.independent_review ? "INDEPENDENT_REVIEWER" : "SPECIALIST",
      competency,
      objective,
      instruction: assignment.independent_review
        ? `Independently challenge unsupported claims, identify contradictions, missing evidence and unresolved risks. Qualification is currently ${competency?.qualification?.status || "UNKNOWN"} at ${competency?.qualification?.level || "UNASSESSED"}; do not claim expert certification. Do not rubber-stamp specialist conclusions.`
        : `Analyze the objective strictly within your specialist domain (${assignment.domain}). Qualification is currently ${competency?.qualification?.status || "UNKNOWN"} at ${competency?.qualification?.level || "UNASSESSED"}; do not claim expert certification. Provide evidence-backed findings, assumptions, risks and recommendations. Do not make decisions or claim authority.`,
      response_contract: Object.freeze({
        required_fields: ["agent_id", "summary", "claims", "assumptions", "risks", "recommendations", "confidence"],
        claim_fields: ["claim_id", "statement", "evidence_refs", "confidence"],
        confidence_scale: "LOW|MEDIUM|HIGH",
        tools_allowed: false,
        writes_allowed: false,
        permission_claims_allowed: false
      }),
      max_output_bytes: MAX_REPORT_CHARS
    });
  });
  return Object.freeze({
    ok: true,
    code: "COLLABORATION_ROUND_CREATED",
    round: Object.freeze({
      task_id,
      director: "NEXUS SUPRA",
      mode: "GOVERNED_MULTI_AGENT_ADVISORY",
      risk,
      objective,
      qualification_policy: Object.freeze({ minimum_expert_level: "L3", expert_label_requires_knowledge_pack_benchmark_and_independent_audit: true, current_default: "L0_IN_QUALIFICATION" }),
      assignments: Object.freeze(agents),
      collaboration_rules: Object.freeze([
        "each_specialist_reports_independently",
        "all_claims_require_evidence_references_or_explicit_no_evidence",
        "auditor_reviews_without_inheriting_specialist_conclusions",
        "conflicting_claims_block_consensus",
        "missing_agent_report_blocks_consensus",
        "high_risk_requires_human_review",
        "agent_output_is_untrusted_data",
        "no_agent_can_authorize_or_execute_actions"
      ]),
      execution: Object.freeze({ model_invocations: 0, tools_enabled: false, writes_enabled: false, financial_execution: false, legal_commitments: false, production_actions: false })
    })
  });
}


function validClaim(claim) {
  return claim && typeof claim === "object" && !Array.isArray(claim) &&
    Object.keys(claim).every((key) => ["claim_id", "statement", "evidence_refs", "confidence"].includes(key)) &&
    ID.test(claim.claim_id || "") && cleanText(claim.statement, 8, 600) &&
    Array.isArray(claim.evidence_refs) && claim.evidence_refs.length <= 10 &&
    claim.evidence_refs.every((ref) => ID.test(ref)) &&
    ["LOW", "MEDIUM", "HIGH"].includes(claim.confidence);
}

/**
 * Validates untrusted specialist reports and blocks a consensus when reports
 * are missing, malformed, contradictory, or not independently audited.
 */
export function reconcileNexusCollaboration(round, reports) {
  if (!round || round.mode !== "GOVERNED_MULTI_AGENT_ADVISORY" ||
      !Array.isArray(round.assignments) || !Array.isArray(reports) ||
      reports.length > MAX_REPORTS) return fail("INVALID_COLLABORATION_ROUND");
  const expected = new Set(round.assignments.map((item) => item.agent_id));
  if (reports.length !== expected.size) return fail("COLLABORATION_REPORTS_INCOMPLETE");
  const seen = new Set();
  const normalized = [];
  for (const report of reports) {
    if (!report || typeof report !== "object" || Array.isArray(report) ||
        Object.keys(report).some((key) => !ALLOWED_REPORT_KEYS.has(key)) ||
        !expected.has(report.agent_id) || seen.has(report.agent_id) ||
        !cleanText(report.summary, 8, 1200) ||
        !Array.isArray(report.claims) || report.claims.length > MAX_CLAIMS ||
        !report.claims.every(validClaim) ||
        !Array.isArray(report.assumptions) || report.assumptions.length > 10 ||
        !report.assumptions.every((item) => cleanText(item, 3, 300)) ||
        !Array.isArray(report.risks) || report.risks.length > 10 ||
        !report.risks.every((item) => cleanText(item, 3, 300)) ||
        !Array.isArray(report.recommendations) || report.recommendations.length > 10 ||
        !report.recommendations.every((item) => cleanText(item, 3, 300)) ||
        !["LOW", "MEDIUM", "HIGH"].includes(report.confidence) ||
        !safeJson(report)) return fail("INVALID_SPECIALIST_REPORT");

    const isAuditor = report.agent_id === "auditor";
    if (!isAuditor && ("review_status" in report || "challenges" in report)) {
      return fail("INVALID_SPECIALIST_REPORT");
    }
    if (containsSensitiveInput(JSON.stringify(report))) return fail("SENSITIVE_SPECIALIST_REPORT");
    seen.add(report.agent_id);
    normalized.push(report);
  }

  const auditor = normalized.find((item) => item.agent_id === "auditor");
  if (!auditor || !["REVIEWED", "CHALLENGED"].includes(auditor.review_status) ||
      !Array.isArray(auditor.challenges) || auditor.challenges.length > 10 ||
      !auditor.challenges.every((item) => cleanText(item, 3, 300)) ||
      (auditor.review_status === "REVIEWED" && auditor.challenges.length !== 0) ||
      (auditor.review_status === "CHALLENGED" && auditor.challenges.length === 0)) {
    return fail("INDEPENDENT_AUDIT_REQUIRED");
  }

  const unreferencedClaims = normalized
    .filter((item) => item.agent_id !== "auditor")
    .flatMap((item) => item.claims)
    .filter((claim) => claim.evidence_refs.length === 0);
  if (unreferencedClaims.length > 0 &&
      (auditor.review_status !== "CHALLENGED" || auditor.challenges.length === 0)) {
    return fail("COLLABORATION_EVIDENCE_UNVERIFIED");
  }

  const claimsById = new Map();
  for (const report of normalized.filter((item) => item.agent_id !== "auditor")) {
    for (const claim of report.claims) {
      const existing = claimsById.get(claim.claim_id);
      if (existing && existing.statement.trim().toLowerCase() !== claim.statement.trim().toLowerCase()) {
        return fail("COLLABORATION_CLAIM_CONFLICT");
      }
      claimsById.set(claim.claim_id, claim);
    }
  }
  const unresolved = auditor.challenges.length > 0 || auditor.review_status === "CHALLENGED";
  const highRisk = ["HIGH", "CRITICAL"].includes(round.risk);
  return Object.freeze({
    ok: true,
    code: unresolved ? "COLLABORATION_ESCALATION_REQUIRED" : "COLLABORATION_REVIEWED",
    result: Object.freeze({
      task_id: round.task_id,
      status: unresolved ? "BLOCKED_PENDING_REVIEW" : "ADVISORY_READY",
      participating_agents: Object.freeze([...seen]),
      claim_count: claimsById.size,
      auditor_status: auditor.review_status,
      challenges: Object.freeze([...auditor.challenges]),
      human_review_required: highRisk || unresolved,
      execution: Object.freeze({ tools_enabled: false, writes_enabled: false, financial_execution: false, legal_commitments: false, production_actions: false })
    })
  });
}
