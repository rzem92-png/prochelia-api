const STATUSES = new Set(["draft", "open", "in_progress", "submitted", "completed", "cancelled"]);
const TRANSITIONS = Object.freeze({
  draft: new Set(["open", "cancelled"]),
  open: new Set(["in_progress", "cancelled"]),
  in_progress: new Set(["submitted", "cancelled"]),
  submitted: new Set(["in_progress", "completed"]),
  completed: new Set(),
  cancelled: new Set(),
});
const text = (value, field, max = 160) => {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    throw new TypeError(`INVALID_${field.toUpperCase()}`);
  }
  return value.trim();
};
const id = (value, field) => text(value, field, 128);

export function createMission(input, now = new Date().toISOString()) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("INVALID_MISSION");
  const tenantId = id(input.tenantId, "tenant_id");
  const ownerId = id(input.ownerId, "owner_id");
  const title = text(input.title, "title", 120);
  const objective = text(input.objective, "objective", 2000);
  const criteria = Array.isArray(input.successCriteria) ? input.successCriteria.map((v) => text(v, "success_criteria", 300)) : [];
  if (criteria.length < 1 || criteria.length > 12) throw new TypeError("INVALID_SUCCESS_CRITERIA");
  return Object.freeze({
    id: id(input.id, "mission_id"), tenantId, ownerId, title, objective,
    status: "draft", successCriteria: Object.freeze(criteria),
    createdAt: now, updatedAt: now, evidence: Object.freeze([]),
  });
}

export function transitionMission(mission, nextStatus, actor, now = new Date().toISOString()) {
  if (!mission || typeof mission !== "object") throw new TypeError("INVALID_MISSION");
  if (!STATUSES.has(nextStatus)) throw new TypeError("INVALID_STATUS");
  if (!actor || actor.tenantId !== mission.tenantId) throw new Error("TENANT_SCOPE_MISMATCH");
  if (actor.userId !== mission.ownerId && actor.role !== "MANAGER") throw new Error("MISSION_FORBIDDEN");
  if (!TRANSITIONS[mission.status]?.has(nextStatus)) throw new Error("INVALID_TRANSITION");
  if (nextStatus === "completed" && (mission.evidence.length === 0 || mission.evidence.some((item) => item.reviewStatus !== "accepted"))) throw new Error("COMPLETION_REQUIRES_ACCEPTED_EVIDENCE");
  return Object.freeze({ ...mission, status: nextStatus, updatedAt: now });
}

export function attachMissionEvidence(mission, evidence, actor, now = new Date().toISOString()) {
  if (!mission || typeof mission !== "object" || !evidence || typeof evidence !== "object") throw new TypeError("INVALID_EVIDENCE");
  if (!actor || actor.tenantId !== mission.tenantId) throw new Error("TENANT_SCOPE_MISMATCH");
  if (mission.status !== "in_progress" && mission.status !== "submitted") throw new Error("EVIDENCE_NOT_ALLOWED_IN_STATUS");
  const submittedBy = id(actor.userId, "actor_id");
  const kind = text(evidence.kind, "evidence_kind", 40);
  const reference = text(evidence.reference, "evidence_reference", 500);
  const visibility = evidence.visibility ?? "private";
  if (!["private", "participants", "public"].includes(visibility)) throw new TypeError("INVALID_EVIDENCE_VISIBILITY");
  const item = Object.freeze({
    id: id(evidence.id, "evidence_id"), kind, reference, visibility,
    submittedBy, submittedAt: now, reviewStatus: "pending",
  });
  return Object.freeze({ ...mission, evidence: Object.freeze([...mission.evidence, item]), updatedAt: now });
}

export function reviewMissionEvidence(mission, evidenceId, decision, actor, now = new Date().toISOString()) {
  if (!mission || !actor || actor.tenantId !== mission.tenantId) throw new Error("TENANT_SCOPE_MISMATCH");
  if (actor.userId !== mission.ownerId && actor.role !== "MANAGER") throw new Error("MISSION_FORBIDDEN");
  if (!["accepted", "rejected", "disputed"].includes(decision)) throw new TypeError("INVALID_EVIDENCE_DECISION");
  let found = false;
  const evidence = mission.evidence.map((item) => {
    if (item.id !== evidenceId) return item;
    found = true;
    return Object.freeze({ ...item, reviewStatus: decision, reviewedBy: actor.userId, reviewedAt: now });
  });
  if (!found) throw new Error("EVIDENCE_NOT_FOUND");
  return Object.freeze({ ...mission, evidence: Object.freeze(evidence), updatedAt: now });
}
