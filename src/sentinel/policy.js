/**
 * SENTINEL BELYBUZ — defensive, fail-closed capability policy.
 * This module grants no connector access and is not an authorization substitute.
 * It defines the minimum contract for a future isolated Preview runtime.
 */
const ALLOWED_REPOSITORIES = new Set([
  "rzem92-png/prochelia-api",
  "rzem92-png/-prochelia"
]);
const ALLOWED_PREVIEW_WORKERS = new Set([
  "prochelia-api-preview",
  "belybuz-nexus-supra-preview"
]);
const READ_ACTIONS = new Set([
  "read_repository_metadata",
  "read_ci_status",
  "read_preview_worker_metadata",
  "read_preview_security_aggregates"
]);
const INTERNAL_ACTIONS = new Set([
  "record_security_finding",
  "append_sentinel_audit_event"
]);
const ALWAYS_DENIED = new Set([
  "read_customer_data", "read_intervenant_data", "read_payment_data",
  "read_secrets", "read_private_keys", "export_data", "cross_tenant_read",
  "write_repository", "create_branch", "create_pull_request", "merge",
  "deploy", "migrate", "change_permissions", "change_secrets",
  "disable_security", "delete_audit_events", "stripe_live",
  "refund", "payout", "transfer_funds", "lock_user_account",
  "legal_commitment", "dpo_signoff", "certify_compliance"
]);
const SEVERITIES = new Set(["INFO", "LOW", "MEDIUM", "HIGH", "CRITICAL"]);
const CATEGORIES = new Set([
  "AUTHENTICATION", "AUTHORIZATION", "TENANT_ISOLATION", "API_SECURITY",
  "SUPPLY_CHAIN", "SECRETS", "BACKUP_RECOVERY", "AVAILABILITY",
  "PRIVACY", "DATA_RETENTION", "COMPLIANCE_GAP", "FRAUD_SIGNAL"
]);
const SECRET_OR_PERSONAL_PATTERN =
  /(?:Bearer\s+[A-Za-z0-9._~+\/-]{16,}|(?:api[_-]?key|password|secret|token|private[_-]?key)\s*[:=]\s*\S{8,}|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|\b\d{10,}\b|(?<!\w)\+?\d(?:[\s().-]*\d){9,}(?!\w))/i;

// No trusted runtime adapter exists yet. Keep this set empty so a plain
// object supplied by any caller can never authorize internal ledger writes.
const TRUSTED_RUNTIME_CONTEXTS = new WeakSet();


function deny(reason) {
  return Object.freeze({ allowed: false, mode: "DENY", reason });
}

function safeText(value, max) {
  return typeof value === "string" && value.trim().length > 0 &&
    value.length <= max && !/[\u0000-\u001f]/.test(value) &&
    !SECRET_OR_PERSONAL_PATTERN.test(value);
}

export function evaluateSentinelAction(input, trustedContext = null) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return deny("INVALID_REQUEST");
  if (String(input.environment || "").toLowerCase() !== "preview") return deny("PREVIEW_ONLY");
  if (ALWAYS_DENIED.has(input.action)) return deny("PROHIBITED_CAPABILITY");
  if (!READ_ACTIONS.has(input.action) && !INTERNAL_ACTIONS.has(input.action)) {
    return deny("ACTION_NOT_ALLOWLISTED");
  }
  const allowedFields = READ_ACTIONS.has(input.action)
    ? new Set(["action", "environment", "scope", "repository", "access", "worker", "raw_logs", "customer_payloads"])
    : input.action === "record_security_finding"
      ? new Set(["action", "environment", "scope", "finding"])
      : new Set(["action", "environment", "scope", "event_type", "correlation_id"]);
  if (Object.keys(input).some(key => !allowedFields.has(key))) return deny("UNEXPECTED_INPUT_FIELD");

  if (READ_ACTIONS.has(input.action)) {
    if (input.scope !== "metadata_only") return deny("METADATA_SCOPE_REQUIRED");
    if (input.action === "read_repository_metadata" || input.action === "read_ci_status") {
      if (!ALLOWED_REPOSITORIES.has(input.repository)) return deny("REPOSITORY_NOT_ALLOWLISTED");
      if (input.access !== "read") {
        return deny(input.repository === "rzem92-png/-prochelia" ? "FRONTEND_READ_ONLY" : "READ_ONLY");
      }
    }
    if (input.action === "read_preview_worker_metadata" ||
        input.action === "read_preview_security_aggregates") {
      if (!ALLOWED_PREVIEW_WORKERS.has(input.worker)) return deny("WORKER_NOT_ALLOWLISTED");
      if (input.raw_logs === true || input.customer_payloads === true) {
        return deny("RAW_OR_CUSTOMER_DATA_PROHIBITED");
      }
    }
    return Object.freeze({
      allowed: true, mode: "READ_ONLY_DEFENSIVE",
      customer_data_access: false, cross_tenant_access: false,
      production_access: false, writes: false
    });
  }

  // Caller-controlled fields are never proof of service identity. The
  // trusted context must be created by the private runtime adapter after its
  // own authentication; it must never be copied from an HTTP payload.
  if (input.scope !== "sentinel_internal") return deny("INTERNAL_LEDGER_ONLY");
  if (!trustedContext || typeof trustedContext !== "object" ||
      !TRUSTED_RUNTIME_CONTEXTS.has(trustedContext)) {
    return deny("TRUSTED_RUNTIME_REQUIRED");
  }
  if (input.action === "record_security_finding") {
    const finding = input.finding;
    const findingFields = new Set(["severity", "category", "title", "summary", "evidence_refs"]);
    if (!finding || typeof finding !== "object" || Array.isArray(finding) ||
        Object.keys(finding).some(key => !findingFields.has(key)) ||
        !SEVERITIES.has(finding.severity) || !CATEGORIES.has(finding.category) ||
        !safeText(finding.title, 160) || !safeText(finding.summary, 1000) ||
        !Array.isArray(finding.evidence_refs) || finding.evidence_refs.length > 20 ||
        finding.evidence_refs.some(ref => !/^[A-Za-z0-9._:-]{1,128}$/.test(ref))) {
      return deny("FINDING_INVALID_OR_SENSITIVE");
    }
  } else if (input.action === "append_sentinel_audit_event") {
    if (!/^[A-Z0-9_]{3,64}$/.test(input.event_type || "") ||
        !/^[A-Za-z0-9._:-]{1,128}$/.test(input.correlation_id || "")) {
      return deny("AUDIT_EVENT_INVALID");
    }
  }
  return Object.freeze({
    allowed: true, mode: "INTERNAL_APPEND_ONLY",
    customer_data_access: false, cross_tenant_access: false,
    production_access: false, external_side_effects: false
  });
}

export const SENTINEL_POLICY = Object.freeze({
  version: "1.0.0",
  default: "DENY",
  environments: Object.freeze(["preview"]),
  repositories: Object.freeze([...ALLOWED_REPOSITORIES]),
  preview_workers: Object.freeze([...ALLOWED_PREVIEW_WORKERS]),
  read_actions: Object.freeze([...READ_ACTIONS]),
  internal_actions: Object.freeze([...INTERNAL_ACTIONS]),
  prohibited_capabilities: Object.freeze([...ALWAYS_DENIED]),
  production_enabled: false,
  customer_data_access: false,
  frontend_write: false,
  legal_signoff: false,
  dpo_signoff: false
});
