/**
 * Nexus Supra internal decision engine.
 *
 * Deterministic policy evaluation only: this module does not execute business
 * actions, scan malware, move money, restore databases, or call external AI.
 * Unknown signals fail closed into manual review.
 */

const DOMAINS = new Set(["security", "fraud", "files", "recovery", "business", "compliance"]);
const SEVERITIES = new Set(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);
const SIGNAL_WEIGHTS = Object.freeze({ LOW: 5, MEDIUM: 20, HIGH: 45, CRITICAL: 100 });
const MAX_SIGNALS = 50;
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const ACTION_PATTERN = /^[A-Z][A-Z0-9_]{1,63}$/;

function resultError(code) {
  return Object.freeze({
    ok: false,
    code,
    risk: "CRITICAL",
    decision: "BLOCK",
    approvalRequired: true,
    executionAllowed: false
  });
}

function validIdentifier(value) {
  return typeof value === "string" && ID_PATTERN.test(value);
}

/**
 * Assess a proposed operation using bounded, explicit signals.
 * The caller must provide authenticated actor and tenant context; this
 * function never infers identity or tenant ownership.
 */
export function assessNexusSupraOperation(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return resultError("INVALID_INPUT");
  const { actor, tenantId, domain, action, signals } = input;

  if (!actor || !validIdentifier(actor.userId) || !validIdentifier(actor.role) ||
      !validIdentifier(tenantId)) return resultError("AUTHENTICATED_TENANT_CONTEXT_REQUIRED");
  if (!DOMAINS.has(domain) || typeof action !== "string" || !ACTION_PATTERN.test(action)) {
    return resultError("UNSUPPORTED_OPERATION");
  }
  if (!Array.isArray(signals) || signals.length > MAX_SIGNALS) {
    return resultError("INVALID_SIGNAL_SET");
  }

  let score = 0;
  let unknownSignal = false;
  const normalizedSignals = [];

  for (const signal of signals) {
    if (!signal || typeof signal !== "object" || Array.isArray(signal) ||
        typeof signal.code !== "string" || !/^[A-Z][A-Z0-9_]{1,63}$/.test(signal.code) ||
        !SEVERITIES.has(signal.severity)) {
      return resultError("MALFORMED_SIGNAL");
    }
    const known = signal.known === true;
    if (!known) unknownSignal = true;
    score += SIGNAL_WEIGHTS[signal.severity];
    normalizedSignals.push(Object.freeze({
      code: signal.code,
      severity: signal.severity,
      known
    }));
  }

  score = Math.min(score, 100);
  const risk = unknownSignal || score >= 70 ? "CRITICAL"
    : score >= 40 ? "HIGH"
      : score >= 15 ? "MEDIUM" : "LOW";

  const decision = risk === "CRITICAL" || risk === "HIGH" ? "BLOCK"
    : risk === "MEDIUM" ? "REVIEW" : "MONITOR";

  return Object.freeze({
    ok: true,
    engine: "NEXUS_SUPRA_INTERNAL",
    engineVersion: "1.0.0",
    tenantId,
    actor: Object.freeze({ userId: actor.userId, role: actor.role }),
    domain,
    action,
    score,
    risk,
    decision,
    approvalRequired: risk === "HIGH" || risk === "CRITICAL",
    executionAllowed: false,
    signals: Object.freeze(normalizedSignals)
  });
}

/**
 * Append a minimal assessment record to the existing append-only audit table.
 * No request payload, personal data, file contents, or secrets are persisted.
 * The database schema independently enforces execution_allowed = 0.
 */
export async function recordNexusSupraAssessment(db, assessment) {
  if (!db || typeof db.prepare !== "function" || !assessment?.ok ||
      assessment.engine !== "NEXUS_SUPRA_INTERNAL" ||
      assessment.executionAllowed !== false ||
      !validIdentifier(assessment.actor?.userId) ||
      !validIdentifier(assessment.actor?.role) ||
      !validIdentifier(assessment.tenantId)) {
    return { ok: false, code: "AUDIT_INPUT_INVALID" };
  }

  try {
    await db.prepare(
      `INSERT INTO supra_audit_events
        (id, actor_user_id, actor_role, event_type, domain, action, risk,
         approval_required, execution_allowed, tenant_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
    ).bind(
      crypto.randomUUID(),
      assessment.actor.userId,
      assessment.actor.role,
      "ASSESSMENT_COMPLETED",
      assessment.domain,
      assessment.action,
      assessment.risk,
      assessment.approvalRequired ? 1 : 0,
      assessment.tenantId
    ).run();
    return { ok: true };
  } catch {
    // Audit failure must be visible to the caller; never silently proceed.
    return { ok: false, code: "AUDIT_WRITE_FAILED" };
  }
}
