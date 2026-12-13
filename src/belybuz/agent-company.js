/**
 * BELYBUZ specialist-agent company: deterministic governance core.
 *
 * This module deliberately does not call an LLM or external tool. It defines
 * trusted agent identities, domain ownership and the executive decision gate.
 * Model execution and tool adapters must be injected by separately reviewed
 * services; no agent may self-grant permissions.
 */
export const AGENTS = Object.freeze([
  { id: "NEXUS_SUPRA", title: "Executive director", domain: "executive_governance", authority: "final_internal_arbitration" },
  { id: "CFO", title: "Finance director", domain: "finance", authority: "recommend_and_execute_within_grants" },
  { id: "LEGAL", title: "Legal and compliance analyst", domain: "legal_compliance", authority: "analyse_and_escalate" },
  { id: "CYBER", title: "Security operations", domain: "security", authority: "monitor_and_contain_within_grants" },
  { id: "NEGOTIATOR", title: "Commercial negotiator", domain: "partnerships_negotiation", authority: "prepare_and_negotiate_nonbinding" },
  { id: "CRISIS", title: "Crisis and continuity lead", domain: "crisis_continuity", authority: "coordinate_and_escalate" },
  { id: "OPERATIONS", title: "Operations director", domain: "operations", authority: "execute_runbooks_within_grants" },
  { id: "ELENA", title: "Creator and participant success", domain: "creator_experience", authority: "creator_workflows_within_grants" },
  { id: "INNOVATION", title: "Innovation director", domain: "research_innovation", authority: "propose_and_run_approved_experiments" },
  { id: "TRUST", title: "Trust and safety director", domain: "trust_safety", authority: "triage_and_escalate_within_grants" },
  { id: "PARTNERSHIPS", title: "Partnerships director", domain: "sponsorships_partnerships", authority: "prepare_and_negotiate_nonbinding" },
  { id: "PRODUCT", title: "Product and experience director", domain: "product_experience", authority: "analyse_and_specify" },
  { id: "ENGINEERING", title: "Engineering director", domain: "software_architecture", authority: "build_and_test_within_reviewed_scope" },
  { id: "DATA", title: "Data and analytics director", domain: "data_analytics", authority: "analyse_authorized_data" },
  { id: "MEDIA", title: "Media infrastructure director", domain: "media_delivery", authority: "operate_media_tools_within_grants" },
  { id: "RIGHTS", title: "Rights and licensing analyst", domain: "intellectual_property", authority: "verify_evidence_and_escalate" },
  { id: "LOCALIZATION", title: "Localization director", domain: "localization", authority: "prepare_and_review_translations" },
  { id: "ACCESSIBILITY", title: "Accessibility director", domain: "accessibility", authority: "audit_and_recommend" },
  { id: "GROWTH", title: "Creator growth director", domain: "creator_growth", authority: "recommend_and_run_approved_experiments" },
  { id: "SUPPORT", title: "Customer support director", domain: "customer_support", authority: "resolve_within_grants_and_escalate" },
  { id: "RISK_FRAUD", title: "Risk and fraud director", domain: "risk_fraud", authority: "detect_and_escalate" },
  { id: "AUDITOR", title: "Independent auditor", domain: "independent_assurance", authority: "read_and_report_independently" }
]);


/**
 * Domain capability catalogue. These are policy identifiers, not connected
 * tools. Runtime adapters must enforce grants server-side before execution.
 */
export const AGENT_CAPABILITIES = Object.freeze({
  NEXUS_SUPRA: ["review_economic_case", "issue_internal_decision", "block_unfunded_commitment", "review_risk_limits"],
  CFO: ["prepare_budget", "forecast_cashflow", "calculate_unit_economics", "reconcile_readonly", "calculate_creator_net", "flag_liquidity_risk"],
  LEGAL: ["map_jurisdiction_requirements", "draft_nonbinding_terms", "review_consumer_disclosures", "track_regulatory_sources", "flag_legal_escalation"],
  CYBER: ["model_threats", "review_security_findings", "triage_alerts", "contain_with_scoped_grant", "prepare_incident_report"],
  NEGOTIATOR: ["prepare_negotiation_brief", "compare_nonbinding_offers", "draft_nonbinding_counteroffer", "record_negotiation_outcome"],
  CRISIS: ["classify_incident", "coordinate_incident_runbook", "prepare_status_update", "prepare_postmortem"],
  OPERATIONS: ["inspect_service_health", "coordinate_runbook", "review_queue_backlog", "prepare_capacity_report", "escalate_sla_breach"],
  ELENA: ["prepare_creator_onboarding", "plan_content_calendar", "prepare_live_runbook", "coordinate_specialists", "prepare_creator_offer", "summarize_verified_mission"],
  INNOVATION: ["research_technology", "draft_experiment", "run_approved_sandbox_experiment", "compare_benchmarks"],
  TRUST: ["triage_user_report", "classify_safety_risk", "prepare_moderation_recommendation", "prepare_appeal_packet"],
  PARTNERSHIPS: ["qualify_partner", "prepare_sponsor_brief", "track_partner_deliverables", "draft_nonbinding_partnership_terms"],
  PRODUCT: ["map_user_journey", "draft_product_requirements", "define_acceptance_criteria", "review_product_metrics"],
  ENGINEERING: ["inspect_code", "propose_patch", "run_scoped_tests", "review_architecture", "prepare_rollback_plan"],
  DATA: ["query_authorized_aggregates", "validate_data_quality", "analyze_product_metrics", "detect_metric_anomaly"],
  MEDIA: ["inspect_media_pipeline", "prepare_transcode_job", "measure_delivery_quality", "report_media_cost"],
  RIGHTS: ["check_rights_evidence", "track_license_scope", "flag_expiring_license", "prepare_rights_review"],
  LOCALIZATION: ["draft_translation", "prepare_subtitles", "review_locale_glossary", "flag_translation_uncertainty"],
  ACCESSIBILITY: ["audit_accessibility", "check_keyboard_paths", "review_caption_coverage", "prepare_remediation_report"],
  GROWTH: ["analyze_creator_cohorts", "prepare_growth_experiment", "measure_campaign_attribution", "recommend_discovery_strategy"],
  SUPPORT: ["lookup_authorized_case", "draft_support_response", "classify_support_issue", "escalate_unresolved_case"],
  RISK_FRAUD: ["analyze_fraud_signals", "flag_velocity_anomaly", "prepare_risk_case", "recommend_manual_review"],
  AUDITOR: ["read_audit_trail", "sample_control_evidence", "report_control_gap", "verify_release_evidence"]
});

export function getAgentCapabilities(agentId) {
  return validId(agentId) ? [...AGENT_CAPABILITIES[agentId]] : null;
}

export const DECISIONS = Object.freeze(["GO", "CONDITIONAL_GO", "NO_GO"]);
export const RESERVED_HUMAN_ACTIONS = Object.freeze([
  "production_deploy", "destructive_data_change", "secret_or_access_change",
  "move_money", "change_payout_destination", "issue_refund",
  "sign_or_accept_binding_contract", "regulated_financial_activity",
  "legal_representation", "permanent_platform_sanction",
  "sensitive_personal_data_decision", "policy_override"
]);

const byId = new Map(AGENTS.map((agent) => [agent.id, agent]));
const validId = (value) => typeof value === "string" && byId.has(value);
const FUNDING_SENSITIVE_ACTIONS = new Set([
  "creator_payout", "launch_paid_campaign", "sponsor_commitment",
  "publish_paid_offer", "fund_prize_pool", "publish_ticketed_event",
  "paid_live_event", "creator_performance_bonus", "purchase_inventory"
]);

export function getAgent(agentId) {
  return validId(agentId) ? { ...byId.get(agentId) } : null;
}

export function listAgents() {
  return AGENTS.map((agent) => ({ ...agent }));
}

/**
 * Resolve tenant/workspace scope only from a trusted server-side membership
 * lookup. Request-body tenant IDs and unverified session claims are never
 * accepted as proof of membership. This is a fail-closed contract helper;
 * the application still must provide and test the authoritative lookup.
 */
export async function resolveAuthorizedTenantContext({
  sessionUserId,
  requestedWorkspaceId = null,
  lookupMemberships
} = {}) {
  if (typeof sessionUserId !== "string" || !sessionUserId ||
      typeof lookupMemberships !== "function") {
    return { ok: false, code: "AUTHENTICATED_MEMBERSHIP_LOOKUP_REQUIRED" };
  }
  let memberships;
  try {
    memberships = await lookupMemberships(sessionUserId);
  } catch {
    return { ok: false, code: "MEMBERSHIP_LOOKUP_FAILED" };
  }
  if (!Array.isArray(memberships)) return { ok: false, code: "MEMBERSHIP_LOOKUP_INVALID" };
  const active = memberships.filter((item) =>
    item && item.status === "ACTIVE" &&
    typeof item.tenantId === "string" && item.tenantId &&
    typeof item.workspaceId === "string" && item.workspaceId &&
    typeof item.role === "string" && item.role
  );
  if (requestedWorkspaceId !== null) {
    if (typeof requestedWorkspaceId !== "string" || !requestedWorkspaceId) {
      return { ok: false, code: "WORKSPACE_SELECTION_INVALID" };
    }
    const matches = active.filter((item) => item.workspaceId === requestedWorkspaceId);
    if (matches.length !== 1) return { ok: false, code: "WORKSPACE_MEMBERSHIP_NOT_AUTHORIZED" };
    return {
      ok: true,
      context: {
        userId: sessionUserId,
        tenantId: matches[0].tenantId,
        workspaceId: matches[0].workspaceId,
        role: matches[0].role,
        membershipVerified: true
      }
    };
  }
  if (active.length === 0) return { ok: false, code: "ACTIVE_MEMBERSHIP_REQUIRED" };
  if (active.length !== 1) return { ok: false, code: "WORKSPACE_SELECTION_REQUIRED" };
  return {
    ok: true,
    context: {
      userId: sessionUserId,
      tenantId: active[0].tenantId,
      workspaceId: active[0].workspaceId,
      role: active[0].role,
      membershipVerified: true
    }
  };
}

export function validateAgentTask(input, actor) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, code: "INVALID_TASK" };
  if (!actor || actor.membershipVerified !== true ||
      typeof actor.userId !== "string" || !actor.userId ||
      typeof actor.tenantId !== "string" || !actor.tenantId ||
      typeof actor.workspaceId !== "string" || !actor.workspaceId ||
      typeof actor.role !== "string" || !actor.role) {
    return { ok: false, code: "AUTHENTICATED_TENANT_WORKSPACE_MEMBERSHIP_REQUIRED" };
  }
  const agentId = String(input.agent_id || "").toUpperCase();
  if (!validId(agentId) || agentId === "NEXUS_SUPRA" || agentId === "AUDITOR") {
    return { ok: false, code: "AGENT_NOT_ASSIGNABLE" };
  }
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const objective = typeof input.objective === "string" ? input.objective.trim() : "";
  if (!title || title.length > 160 || !objective || objective.length > 4000) {
    return { ok: false, code: "INVALID_TASK_CONTENT" };
  }
  // Client-supplied permissions, priority, execution status and approvals are
  // intentionally ignored: the server owns all security-sensitive fields.
  return {
    ok: true,
    task: {
      agent_id: agentId,
      title,
      objective,
      tenant_id: actor.tenantId,
      workspace_id: actor.workspaceId,
      requester_id: actor.userId,
      status: "QUEUED",
      priority: "NORMAL",
      approval_required: 0
    }
  };
}

/**
 * Validate a fully costed commercial case using integer minor currency units.
 * This is a deterministic release gate, not a ledger or payment processor.
 * The caller must supply verified, authoritative amounts and evidence.
 */
export function validateCommercialEconomicCase(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, code: "ECONOMIC_CASE_REQUIRED" };
  }
  if (typeof value.currency !== "string" || !/^[A-Z]{3}$/.test(value.currency)) {
    return { ok: false, code: "ECONOMIC_CURRENCY_INVALID" };
  }
  const fields = [
    "gross_collected_minor",
    "psp_fees_minor",
    "taxes_minor",
    "refund_reserve_minor",
    "chargeback_reserve_minor",
    "creator_net_minor",
    "rights_delivery_media_support_acquisition_costs_minor",
    "contribution_margin_minor",
    "creator_hours_minutes"
  ];
  for (const field of fields) {
    if (!Number.isSafeInteger(value[field]) || value[field] < 0) {
      return { ok: false, code: "ECONOMIC_AMOUNT_INVALID", field };
    }
  }
  if (value.creator_net_minor > 0 && value.creator_hours_minutes <= 0) {
    return { ok: false, code: "CREATOR_TIME_BASIS_REQUIRED" };
  }
  const calculatedMargin = value.gross_collected_minor -
    value.psp_fees_minor -
    value.taxes_minor -
    value.refund_reserve_minor -
    value.chargeback_reserve_minor -
    value.creator_net_minor -
    value.rights_delivery_media_support_acquisition_costs_minor;
  if (!Number.isSafeInteger(calculatedMargin) || calculatedMargin !== value.contribution_margin_minor) {
    return { ok: false, code: "CONTRIBUTION_MARGIN_NOT_RECONCILED" };
  }
  if (calculatedMargin <= 0) {
    return { ok: false, code: "CONTRIBUTION_MARGIN_NOT_POSITIVE" };
  }
  return {
    ok: true,
    currency: value.currency,
    contribution_margin_minor: calculatedMargin,
    creator_net_minor: value.creator_net_minor,
    creator_hours_minutes: value.creator_hours_minutes
  };
}

export function evaluateExecutiveDecision(input = {}) {
  const evidence = input.evidence && typeof input.evidence === "object" ? input.evidence : {};
  const blockers = [];
  const conditions = [];
  const action = String(input.action || "internal_operation");
  const rawAdvance = input.founder_personal_advance_eur ?? 0;
  const amount = Number(rawAdvance);

  if (RESERVED_HUMAN_ACTIONS.includes(action)) blockers.push("HUMAN_APPROVAL_REQUIRED");
  if (!Number.isFinite(amount) || amount < 0) blockers.push("INVALID_FOUNDER_ADVANCE_AMOUNT");
  else if (amount > 0) blockers.push("FOUNDER_PERSONAL_ADVANCE_FORBIDDEN");
  if (input.verified_funding === false ||
      (FUNDING_SENSITIVE_ACTIONS.has(action) && input.verified_funding !== true)) {
    blockers.push("FUNDING_NOT_VERIFIED");
  }
  if (FUNDING_SENSITIVE_ACTIONS.has(action)) {
    const economicCase = validateCommercialEconomicCase(input.economic_case);
    if (!economicCase.ok) blockers.push(economicCase.code);
  }
  if (input.unresolved_critical_risk === true) blockers.push("CRITICAL_RISK_UNRESOLVED");
  if (input.cross_tenant_access === true) blockers.push("TENANT_ISOLATION_VIOLATION");
  if (input.audit_evidence === false) conditions.push("INDEPENDENT_AUDIT_EVIDENCE_REQUIRED");
  if (input.rollback_plan === false) conditions.push("ROLLBACK_PLAN_REQUIRED");
  if (input.legal_review_required === true && input.legal_review_complete !== true) {
    conditions.push("LEGAL_REVIEW_REQUIRED");
  }
  if (input.security_review_required === true && input.security_review_complete !== true) {
    conditions.push("SECURITY_REVIEW_REQUIRED");
  }
  if (input.cost_review_required === true && input.cost_review_complete !== true) {
    conditions.push("COST_REVIEW_REQUIRED");
  }
  if (evidence.complete === false) conditions.push("EVIDENCE_INCOMPLETE");

  const decision = blockers.length ? "NO_GO" : conditions.length ? "CONDITIONAL_GO" : "GO";
  return Object.freeze({
    decision,
    blockers: [...new Set(blockers)],
    conditions: [...new Set(conditions)],
    human_approval_required: blockers.includes("HUMAN_APPROVAL_REQUIRED"),
    final_authority: "NEXUS_SUPRA",
    executed: false,
    note: "Decision record only; this evaluator does not execute tools, move funds, or grant permissions."
  });
}

export function canAgentExecute(agentId, action, grants = []) {
  if (!validId(agentId) || !Array.isArray(grants)) return false;
  if (agentId === "NEXUS_SUPRA" || agentId === "AUDITOR") return false;
  if (RESERVED_HUMAN_ACTIONS.includes(action)) return false;
  return grants.includes(action);
}
