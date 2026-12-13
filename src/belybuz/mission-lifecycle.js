/**
 * BELYBUZ mission lifecycle policy.
 *
 * Pure policy/state-transition layer for a durable mission repository.
 * It deliberately performs no network, model, database, or tool operation.
 * A production adapter must persist transitions atomically and enforce the
 * authenticated tenant context before calling this module.
 */
const STATES = new Set(["QUEUED", "RUNNING", "WAITING_APPROVAL", "SUCCEEDED", "FAILED", "CANCELLED"]);
const TERMINAL = new Set(["SUCCEEDED", "FAILED", "CANCELLED"]);
const TRANSITIONS = Object.freeze({
  QUEUED: new Set(["RUNNING", "CANCELLED"]),
  RUNNING: new Set(["WAITING_APPROVAL", "SUCCEEDED", "FAILED", "QUEUED", "CANCELLED"]),
  WAITING_APPROVAL: new Set(["QUEUED", "CANCELLED"]),
  SUCCEEDED: new Set(),
  FAILED: new Set(["QUEUED", "CANCELLED"]),
  CANCELLED: new Set()
});
const RESERVED = new Set([
  "production_deploy", "destructive_data_change", "secret_or_access_change",
  "move_money", "change_payout_destination", "issue_refund",
  "sign_or_accept_binding_contract", "regulated_financial_activity",
  "legal_representation", "permanent_platform_sanction",
  "sensitive_personal_data_decision", "policy_override"
]);

export function validateMissionContext(actor, mission) {
  if (!actor || typeof actor.userId !== "string" || !actor.userId ||
      typeof actor.tenantId !== "string" || !actor.tenantId) return { ok: false, code: "AUTH_REQUIRED" };
  if (!mission || typeof mission !== "object" || Array.isArray(mission)) return { ok: false, code: "INVALID_MISSION" };
  if (mission.tenant_id !== actor.tenantId) return { ok: false, code: "TENANT_MISMATCH" };
  if (mission.requester_id !== actor.userId && actor.canManageMissions !== true) return { ok: false, code: "FORBIDDEN" };
  if (!STATES.has(mission.status)) return { ok: false, code: "INVALID_STATE" };
  return { ok: true };
}

export function transitionMission(mission, nextState, metadata = {}) {
  if (!mission || !STATES.has(mission.status) || !STATES.has(nextState)) {
    return { ok: false, code: "INVALID_STATE" };
  }
  if (!TRANSITIONS[mission.status].has(nextState)) return { ok: false, code: "TRANSITION_NOT_ALLOWED" };
  if (nextState === "WAITING_APPROVAL" && metadata.approval_required !== true) {
    return { ok: false, code: "APPROVAL_REQUIREMENT_MISSING" };
  }
  if (nextState === "SUCCEEDED" && metadata.verified_result !== true) {
    return { ok: false, code: "RESULT_NOT_VERIFIED" };
  }
  if (nextState === "QUEUED" && mission.status === "FAILED" && metadata.retry_authorized !== true) {
    return { ok: false, code: "RETRY_NOT_AUTHORIZED" };
  }
  return {
    ok: true,
    mission: {
      ...mission,
      status: nextState,
      updated_at: typeof metadata.now === "string" ? metadata.now : null,
      last_error_code: nextState === "FAILED" ? (metadata.error_code || "UNSPECIFIED") : null
    }
  };
}

export function authorizeMissionAction({ actor, mission, action, grant, now = Date.now() }) {
  const context = validateMissionContext(actor, mission);
  if (!context.ok) return context;
  if (typeof action !== "string" || !action) return { ok: false, code: "INVALID_ACTION" };
  if (RESERVED.has(action)) return { ok: false, code: "HUMAN_APPROVAL_REQUIRED" };
  if (!grant || grant.tenant_id !== actor.tenantId || grant.user_id !== actor.userId ||
      grant.mission_id !== mission.id || grant.action !== action ||
      !Number.isFinite(grant.expires_at) || grant.expires_at <= now ||
      grant.revoked === true) return { ok: false, code: "VALID_GRANT_REQUIRED" };
  return { ok: true };
}

export function isTerminalMissionState(status) {
  return TERMINAL.has(status);
}
