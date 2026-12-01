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
  triage: ["orbit"], discovery: ["orbit"], existing_solution: ["orbit"], workflow_composition: ["orbit"],
  clarification_needed: ["orbit"], candidate_gap: ["orbit"], product_spec: ["product_agent", "reviewer"],
  approved_prototype: ["reviewer"], sandbox_build: ["developer_agent"], tests: ["developer_agent", "test_agent"],
  security_review: ["security_reviewer"], preview: ["reviewer"], release_review: ["reviewer"],
  available: ["release_approver"], paused: ["reviewer", "product_agent"], blocked: ["security_reviewer", "reviewer", "developer_agent"],
  rejected: ["reviewer"], withdrawn: ["user"], iteration: ["release_approver", "product_agent"], retired: ["release_approver"]
});
const TRANSITIONS = Object.freeze({
  received: ["triage", "withdrawn"], triage: ["discovery", "clarification_needed", "candidate_gap", "rejected", "withdrawn"],
  discovery: ["existing_solution", "workflow_composition", "clarification_needed", "candidate_gap", "withdrawn"],
  existing_solution: ["withdrawn"], workflow_composition: ["candidate_gap", "withdrawn"],
  clarification_needed: ["discovery", "withdrawn"], candidate_gap: ["product_spec", "paused", "rejected", "withdrawn"],
  product_spec: ["approved_prototype", "paused", "rejected"], approved_prototype: ["sandbox_build", "paused"],
  sandbox_build: ["tests", "blocked", "paused"], tests: ["security_review", "sandbox_build", "blocked"],
  security_review: ["preview", "sandbox_build", "blocked"], preview: ["release_review", "sandbox_build", "paused"],
  release_review: ["available", "preview", "blocked"], available: ["iteration", "retired"],
  iteration: ["tests", "security_review", "retired"], paused: ["triage", "candidate_gap", "product_spec", "approved_prototype", "sandbox_build", "preview"],
  blocked: ["triage", "candidate_gap", "product_spec", "approved_prototype", "sandbox_build"], rejected: [], withdrawn: [], retired: []
});
const ALLOWED_INPUT_MODES = new Set(["text", "voice_transcript"]);
const ALLOWED_REUSE_CONSENT = new Set(["ask_before_reusing", "reuse_anonymized", "do_not_reuse"]);
const RELEASE_EVIDENCE_KEYS = Object.freeze(["implemented", "tests", "security", "privacy", "accessibility", "cost_review", "documentation", "rollback"]);
function isRecord(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
function deepFreezeCopy(value) {
  if (Array.isArray(value)) return Object.freeze(value.map(deepFreezeCopy));
  if (isRecord(value)) return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, deepFreezeCopy(item)])));
  return value;
}
function boundedText(value, maxLength) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}
export function createToolRequest(input, trustedContext, now = new Date()) {
  const errors = [];
  if (!isRecord(input)) return { ok: false, errors: ["request payload must be an object"] };
  if (!isRecord(trustedContext)) return { ok: false, errors: ["trusted auth context required"] };
  if (input.context !== undefined && input.context !== null && !isRecord(input.context)) errors.push("context must be an object");
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) errors.push("timestamp invalid");
  const requestText = boundedText(input.request_text, 2000);
  const inputMode = input.input_mode ?? "text";
  const consent = input.reuse_consent ?? "ask_before_reusing";
  const allowedTopLevel = new Set(["request_text", "input_mode", "context", "reuse_consent"]);
  const unexpectedTopLevel = Object.keys(input).filter((key) => !allowedTopLevel.has(key));
  const context = isRecord(input.context) ? input.context : {};
  const allowedContext = new Set(["creator_vertical", "desired_outcome", "constraints", "availability_minutes_per_week"]);
  const unexpectedContext = Object.keys(context).filter((key) => !allowedContext.has(key));
  if (unexpectedTopLevel.length) errors.push(`unexpected fields: ${unexpectedTopLevel.join(",")}`);
  if (unexpectedContext.length) errors.push(`unexpected context fields: ${unexpectedContext.join(",")}`);
  if (!requestText || typeof input.request_text !== "string" || input.request_text.length > 2000) errors.push("request_text must be 1..2000 characters");
  if (!ALLOWED_INPUT_MODES.has(inputMode)) errors.push("input_mode invalid");
  if (!ALLOWED_REUSE_CONSENT.has(consent)) errors.push("reuse_consent invalid");
  if (typeof trustedContext.ownerId !== "string" || !trustedContext.ownerId.trim() || trustedContext.ownerId.length > 128) errors.push("trusted ownerId required");
  if (typeof trustedContext.tenantId !== "string" || !trustedContext.tenantId.trim() || trustedContext.tenantId.length > 128) errors.push("trusted tenantId required");
  if (errors.length) return { ok: false, errors };
  const safeContext = {};
  if (typeof context.creator_vertical === "string") safeContext.creator_vertical = boundedText(context.creator_vertical, 80);
  if (typeof context.desired_outcome === "string") safeContext.desired_outcome = boundedText(context.desired_outcome, 300);
  if (Array.isArray(context.constraints)) safeContext.constraints = context.constraints.slice(0, 10).filter((v) => typeof v === "string").map((v) => boundedText(v, 120));
  if (Number.isFinite(context.availability_minutes_per_week)) safeContext.availability_minutes_per_week = Math.max(0, Math.min(10080, Math.floor(context.availability_minutes_per_week)));
  const id = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : null;
  if (!id) return { ok: false, errors: ["secure request ID generation unavailable"] };
  const timestamp = now.toISOString();
  return { ok: true, request: deepFreezeCopy({
    request_id: id, owner_id: trustedContext.ownerId.trim(), tenant_id: trustedContext.tenantId.trim(),
    request_text: requestText, input_mode: inputMode, context: safeContext, reuse_consent: consent,
    status: "received", created_at: timestamp, updated_at: timestamp, version: 1
  }) };
}
export function canUserEditRequest(request) {
  return Boolean(request && USER_EDITABLE_STATUSES.has(request.status));
}
export function transitionToolRequest(request, nextStatus, actor, options = {}, now = new Date()) {
  if (!request || !REQUEST_STATUSES.includes(request.status)) return { ok: false, reason: "INVALID_CURRENT_STATE" };
  if (!isRecord(actor) || typeof actor.role !== "string" || !actor.role.trim() || typeof actor.actorId !== "string" || !actor.actorId.trim() || typeof actor.tenantId !== "string" || !actor.tenantId.trim()) return { ok: false, reason: "TRUSTED_ACTOR_REQUIRED" };
  if (typeof request.request_id !== "string" || !request.request_id.trim() || typeof request.owner_id !== "string" || !request.owner_id.trim() || typeof request.tenant_id !== "string" || !request.tenant_id.trim()) return { ok: false, reason: "REQUEST_SCOPE_REQUIRED" };
  if (actor.tenantId.trim() !== request.tenant_id.trim()) return { ok: false, reason: "TENANT_MISMATCH" };
  if (!Number.isSafeInteger(request.version) || request.version < 1 || request.version >= Number.MAX_SAFE_INTEGER) return { ok: false, reason: "INVALID_REQUEST_VERSION" };
  if (!REQUEST_STATUSES.includes(nextStatus)) return { ok: false, reason: "INVALID_NEXT_STATE" };
  if (TERMINAL_STATUSES.has(request.status)) return { ok: false, reason: "TERMINAL_STATE" };
  if (!TRANSITIONS[request.status]?.includes(nextStatus)) return { ok: false, reason: "TRANSITION_NOT_ALLOWED" };
  const allowedActors = ACTOR_POLICY[nextStatus];
  if (!allowedActors || !allowedActors.includes(actor.role)) return { ok: false, reason: "ACTOR_NOT_AUTHORIZED" };
  if (nextStatus === "withdrawn" && (typeof actor.userId !== "string" || !actor.userId.trim() || actor.userId.trim() !== request.owner_id.trim())) return { ok: false, reason: "OWNER_ONLY_WITHDRAWAL" };
  if (nextStatus === "available") {
    const evidence = options?.releaseEvidence;
    if (evidence === undefined) return { ok: false, reason: "RELEASE_EVIDENCE_INCOMPLETE" };
    if (!isRecord(evidence) || Object.keys(evidence).some((key) => !RELEASE_EVIDENCE_KEYS.includes(key)) || Object.values(evidence).some((value) => typeof value !== "boolean")) return { ok: false, reason: "RELEASE_EVIDENCE_INVALID" };
    if (RELEASE_EVIDENCE_KEYS.some((key) => evidence[key] !== true)) return { ok: false, reason: "RELEASE_EVIDENCE_INCOMPLETE" };
  }
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) return { ok: false, reason: "INVALID_TIMESTAMP" };
  const timestamp = now.toISOString();
  const updated = deepFreezeCopy({ ...request, status: nextStatus, updated_at: timestamp, version: request.version + 1 });
  const event = Object.freeze({ request_id: request.request_id, from: request.status, to: nextStatus, actor_id: actor.actorId, actor_role: actor.role, timestamp });
  return { ok: true, request: updated, event };
}
export function userEditableFields(input) {
  if (!isRecord(input)) return { ok: false, unexpected: ["<invalid payload>"] };
  const allowed = ["request_text", "context", "reuse_consent"];
  const unexpected = Object.keys(input).filter((key) => !allowed.includes(key));
  return { ok: unexpected.length === 0, unexpected };
}
