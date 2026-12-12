const EVENT_PLANS = Object.freeze({
  ECONOMIC_SHOCK: Object.freeze({
    signals: ["demand_drop", "late_payments", "provider_capacity_loss", "cash_runway_pressure"],
    first_actions: ["freeze nonessential discretionary spend for review", "reforecast cash and unit economics", "prioritize critical services", "review supplier and provider continuity"],
    specialist: ["CFO", "OPERATIONS", "AUDITOR"]
  }),
  PAYMENT_OUTAGE: Object.freeze({
    signals: ["psp_unavailable", "webhook_backlog", "reconciliation_gap", "duplicate_payment_risk"],
    first_actions: ["disable unsafe payment retries", "preserve idempotency keys and event evidence", "reconcile provider and internal ledger", "publish payment status without exposing financial data"],
    specialist: ["CFO", "CYBER", "OPERATIONS", "AUDITOR"]
  }),
  CYBER_INCIDENT: Object.freeze({
    signals: ["credential_compromise", "unauthorized_access", "data_integrity_alert", "service_exfiltration_signal"],
    first_actions: ["activate incident commander", "contain affected identity or service", "preserve forensic evidence", "assess data and service scope", "evaluate notification obligations with privacy counsel"],
    specialist: ["CYBER", "LEGAL", "OPERATIONS", "AUDITOR"]
  }),
  GEOPOLITICAL_DISRUPTION: Object.freeze({
    signals: ["border_or_transport_disruption", "sanctions_or_export_control_change", "regional_payment_restriction", "personnel_safety_alert"],
    first_actions: ["prioritize people and service user safety", "pause affected route or market for human review", "check current sanctions and local law", "protect personal data and financial records", "assess lawful alternative service capacity"],
    specialist: ["LEGAL", "CRISIS", "OPERATIONS", "CFO", "AUDITOR"]
  }),
  REGULATORY_CHANGE: Object.freeze({
    signals: ["new_rule_published", "license_or_reporting_change", "cross_border_transfer_change", "contract_or_tax_obligation_change"],
    first_actions: ["identify affected jurisdictions and effective dates", "map products, data and contracts in scope", "obtain qualified local legal and tax review", "prepare controlled change plan"],
    specialist: ["LEGAL", "OPERATIONS", "AUDITOR"]
  }),
  REGIONAL_OUTAGE: Object.freeze({
    signals: ["cloud_region_unavailable", "database_degradation", "backup_restore_alert", "critical_dependency_failure"],
    first_actions: ["declare degraded service mode", "verify backup freshness and integrity", "measure recovery point and recovery time", "restore only into an isolated environment first", "communicate confirmed service impact"],
    specialist: ["CYBER", "OPERATIONS", "CRISIS", "AUDITOR"]
  })
});

const SEVERITIES = new Set(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);
const JURISDICTIONS = new Set(["FR", "EU", "DZ", "INTERNATIONAL"]);
const TYPES = new Set(Object.keys(EVENT_PLANS));

const freeze = (value) => {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
};

export function buildNexusCrisisPlan({ event_type, severity, jurisdictions } = {}) {
  if (!TYPES.has(event_type)) return { ok: false, code: "UNKNOWN_CRISIS_EVENT", plan: null };
  if (!SEVERITIES.has(severity)) return { ok: false, code: "INVALID_CRISIS_SEVERITY", plan: null };
  if (!Array.isArray(jurisdictions) || jurisdictions.length === 0 ||
      jurisdictions.some((value) => !JURISDICTIONS.has(value)) ||
      new Set(jurisdictions).size !== jurisdictions.length) {
    return { ok: false, code: "INVALID_CRISIS_JURISDICTIONS", plan: null };
  }

  const source = EVENT_PLANS[event_type];
  const highImpact = severity === "HIGH" || severity === "CRITICAL";
  const plan = freeze({
    director: "NEXUS SUPRA",
    mode: "ADVISORY_CRISIS_RESPONSE",
    event_type,
    severity,
    jurisdictions: [...jurisdictions],
    triggers_to_verify: [...source.signals],
    response_sequence: [
      { phase: "STABILIZE", owner: "CRISIS", steps: ["confirm incident commander", "protect people and prevent further harm"] },
      { phase: "ASSESS", owner: "AUDITOR", steps: ["separate verified facts from assumptions", "record sources, timestamps and uncertainty", "identify affected tenants, services and jurisdictions"] },
      { phase: "CONTAIN_AND_CONTINUE", owner: "OPERATIONS", steps: [...source.first_actions] },
      { phase: "LEGAL_AND_FINANCIAL_REVIEW", owner: "LEGAL+CFO", steps: ["check applicable local obligations and contractual duties", "quantify exposure and cash impact", "escalate to qualified counsel and finance owner"] },
      { phase: "COMMUNICATE", owner: "HUMAN_INCIDENT_LEAD", steps: ["communicate only verified impact", "provide next update time", "protect confidential and personal data"] },
      { phase: "RECOVER_AND_LEARN", owner: "OPERATIONS+AUDITOR", steps: ["restore from verified recovery point", "validate integrity and service safety", "record lessons and corrective actions"] }
    ],
    specialist_team: [...new Set([...source.specialist, "NEGOTIATOR"])],
    mandatory_controls: [
      "tenant_scoped_incident_record",
      "evidence_provenance_and_timestamps",
      "least_privilege_and_access_review",
      "human_incident_commander",
      "human_approval_for_external_or_binding_actions",
      "legal_and_privacy_review_by_jurisdiction",
      "post_incident_review"
    ],
    escalation_required: highImpact || jurisdictions.length > 1,
    execution: {
      automated_external_actions: false,
      financial_actions: false,
      legal_commitments: false,
      production_changes: false,
      safety_decisions_without_human: false
    }
  });
  return Object.freeze({ ok: true, code: "CRISIS_PLAN_CREATED", plan });
}
