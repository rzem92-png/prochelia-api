/**
 * ORBIT tool-request lifecycle prototype.
 * Pure validation/state transitions; persistence and authentication are deliberately absent.
 * Callers must supply trusted owner/tenant identifiers from verified auth context.
 */

export const REQUEST_STATUSES = Object.freeze([
  "received", "triage", "discovery", "existing_solution", "workflow_composition",
  "clarification_needed", "candidate_gap", "product_spec", "approved_prototype",
  "sandbox_build", "tests", "security_review", "preview", "release_review", "available",
  "withdrawn", "rejected", "blocked", "paused", "retired"
]);

const USER_EDITABLE_STATUSES = new Set(["received", "triage", "discovery", "clarification_needed", "candidate_gap"]);
const TERMINAL_STATUSES = new Set(["withdrawn", "rejected", "retired"]);
const ACTOR_POLICY = Object.freeze({
  triage: ["orbit"],
  discovery: ["orbit"],
  existing_solution: ["orbit"],
  workflow_composition: ["orbit"],
  clarification_needed: ["orbit"],
  candidate_gap: ["orbit"],
  product_spec: ["product_agent", "reviewer"],
  approved_prototype: ["reviewer"],
  sandbox_build: ["developer_agent"],
  tests: ["developer_agent", "test_agent"],
  security_review: ["security_reviewer"],
  preview: ["reviewer"],
  release_review: ["reviewer"],
  available: ["release_approver"],
  paused: ["reviewer", "product_agent"],
  blocked: ["security_reviewer", "reviewer", "developer_agent"],
  rejected: ["reviewer"],
  withdrawn: ["user"],
  iteration: ["release_approver", "product_agent"],
  retired: ["release_approver"]
});

const TRANSITIONS = Object.freeze({
  received: ["triage", "withdrawn"],
  triage: ["discovery", "clarification_needed", "candidate_gap", "rejected", "withdrawn"],
  discovery: ["existing_solution", "workflow_composition", "clarification_needed", "candidate_gap", "withdrawn"],
  existing_solution: ["withdrawn"],
  workflow_composition: ["candidate_gap", "withdrawn"],
  clarification_needed: ["discovery", "withdrawn"],
  candidate_gap: ["product_spec", "paused", "rejected", "withdrawn"],
  product_spec: ["approved_prototype", "paused", "rejected"],
  approved_prototype: ["sandbox_build", "paused"],
  sandbox_build: ["tests", "blocked", "paused"],
  tests: ["security_review", "sandbox_build", "blocked"],
  security_review: ["preview", "sandbox_build", "blocked"],
  preview: ["release_review", "sandbox_build", "paused"],
  release_review: ["available", "preview", "blocked"],
  available: ["iteration", "retired"],
  iteration: ["tests", "security_review", "retired"],
  paused: ["triage", "candidate_gap", "product_spec", "approved_prototype", "sandbox_build", "preview"],
  blocked: ["triage", "candidate_gap", "product_spec", "approved_prototype", "sandbox_build"],
  rejected: [],
  withdrawn: [],
  retired: []
});

const ALLOWED_INPUT_MODES = new Set(["text", "voice_transcript"]);
const ALLOWED_REUSE_CONSENT = new Set(["ask_before_reusing", "reuse_anonymized", "do_not_reuse"]);

function boundedText(value, maxLength) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

export function createToolRequest(input, trustedContext, now = new Date()) {
  const errors = [];
  const requestText = boundedText(input?.request_text, 2000);
  const inputMode = input?.input_mode ?? "text";
  const consent = input?.reuse_consent ?? "ask_before_reusing";
  const allowedTopLevel = new Set(["request_text", "input_mode", "context", "reuse_consent"]);
  const unexpectedTopLevel = Object.keys(input || {}).filter((key) => !allowedTopLevel.has(key));
  const allowedContext = new Set(["creator_vertical", "desired_outcome", "constraints", "availability_minutes_per_week"]);
  const unexpectedContext = Object.keys(input?.context || {}).filter((key) => !allowedContext.has(key));

  if (unexpectedTopLevel.length) errors.push(`unexpected fields: ${unexpectedTopLevel.join(",")}`);
  if (unexpectedContext.length) errors.push(`unexpected context fields: ${unexpectedContext.join(",")}`);
  if (!requestText || typeof input?.request_text !== "string" || input.request_text.length > 2000) errors.push("request_text must be 1..2000 characters");
  if (!ALLOWED_INPUT_MODES.has(inputMode)) errors.push("input_mode invalid");
  if (!ALLOWED_REUSE_CONSENT.has(consent)) errors.push("reuse_consent invalid");
  if (!trustedContext || typeof trustedContext.ownerId !== "string" || !trustedContext.ownerId.trim()) errors.push("trusted ownerId required");
  if (!trustedContext || typeof trustedContext.tenantId !== "string" || !trustedContext.tenantId.trim()) errors.push("trusted tenantId required");
  if (input?.agent_directive !== undefined || input?.priority_override !== undefined || input?.status !== undefined) errors.push("agent directives/status/priority are not accepted");

  if (errors.length) return { ok: false, errors };

  const safeContext = {};
  if (typeof input.context?.creator_vertical === "string") safeContext.creator_vertical = boundedText(input.context.creator_vertical, 80);
  if (typeof input.context?.desired_outcome === "string") safeContext.desired_outcome = boundedText(input.context.desired_outcome, 300);
  if (Array.isArray(input.context?.constraints)) safeContext.constraints = input.context.constraints.slice(0, 10).filter((v) => typeof v === "string").map((v) => boundedText(v, 120));
  if (Number.isFinite(input.context?.availability_minutes_per_week)) safeContext.availability_minutes_per_week = Math.max(0, Math.min(10080, Math.floor(input.context.availability_minutes_per_week)));

  const id = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : null;
  if (!id) return { ok: false, errors: ["secure request ID generation unavailable"] };

  return {
    ok: true,
    request: Object.freeze({
      request_id: id,
      owner_id: trustedContext.ownerId,
      tenant_id: trustedContext.tenantId,
      request_text: requestText,
      input_mode: inputMode,
      context: safeContext,
      reuse_consent: consent,
      status: "received",
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
      version: 1
    })
  };
}

export function canUserEditRequest(request) {
  return Boolean(request && USER_EDITABLE_STATUSES.has(request.status));
}

export function transitionToolRequest(request, nextStatus, actor, options = {}, now = new Date()) {
  if (!request || !REQUEST_STATUSES.includes(request.status)) return { ok: false, reason: "INVALID_CURRENT_STATE" };
  if (!actor || typeof actor !== "object" || typeof actor.role !== "string" || typeof actor.actorId !== "string") return { ok: false, reason: "TRUSTED_ACTOR_REQUIRED" };
  if (request.tenant_id && actor.tenantId !== request.tenant_id) return { ok: false, reason: "TENANT_MISMATCH" };
  if (!REQUEST_STATUSES.includes(nextStatus)) return { ok: false, reason: "INVALID_NEXT_STATE" };
  if (TERMINAL_STATUSES.has(request.status)) return { ok: false, reason: "TERMINAL_STATE" };
  if (!TRANSITIONS[request.status]?.includes(nextStatus)) return { ok: false, reason: "TRANSITION_NOT_ALLOWED" };

  const allowedActors = ACTOR_POLICY[nextStatus];
  if (!allowedActors || !allowedActors.includes(actor.role)) return { ok: false, reason: "ACTOR_NOT_AUTHORIZED" };
  if (nextStatus === "withdrawn" && actor.userId !== request.owner_id) return { ok: false, reason: "OWNER_ONLY_WITHDRAWAL" };
  if (nextStatus === "available") {
    if (actor.role !== "release_approver") return { ok: false, reason: "RELEASE_APPROVER_REQUIRED" };
    const evidence = options.releaseEvidence || {};
    const required = ["implemented", "tests", "security", "privacy", "accessibility", "cost_review", "documentation", "rollback"];
    if (required.some((key) => evidence[key] !== true)) return { ok: false, reason: "RELEASE_EVIDENCE_INCOMPLETE" };
  }


  const updated = Object.freeze({
    ...request,
    status: nextStatus,
    updated_at: now.toISOString(),
    version: Number(request.version || 0) + 1
  });
  const event = Object.freeze({ request_id: request.request_id, from: request.status, to: nextStatus, actor_id: actor.actorId, actor_role: actor.role, timestamp: now.toISOString() });
  return { ok: true, request: updated, event };
}

export function userEditableFields(input) {
  const allowed = ["request_text", "context", "reuse_consent"];
  const unexpected = Object.keys(input || {}).filter((key) => !allowed.includes(key));
  return { ok: unexpected.length === 0, unexpected };
}
