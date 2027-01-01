// NEXUS SUPRA — quality-case policy evaluator
// Pure policy decision only: this module never performs workflow mutations.
const STATES = new Set(["OPEN", "TRIAGED", "INVESTIGATING", "RESOLVED", "CLOSED", "REOPENED"]);
const CATEGORIES = new Set([
  "service_quality", "safety", "provider_conduct", "customer_conduct",
  "billing", "compliance", "technical", "other"
]);
const TRANSITIONS = new Map([
  ["OPEN", new Set(["TRIAGED"])],
  ["TRIAGED", new Set(["INVESTIGATING"])],
  ["INVESTIGATING", new Set(["RESOLVED"])],
  ["RESOLVED", new Set(["CLOSED"])],
  ["CLOSED", new Set(["REOPENED"])],
  ["REOPENED", new Set(["TRIAGED", "INVESTIGATING"])]
]);
const HUMAN_REVIEW_CATEGORIES = new Set(["safety", "provider_conduct", "customer_conduct"]);

function fail(reason) {
  return { ok: false, reason, ownerAssigned: false, executionAllowed: false };
}

function evaluate(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return fail("INVALID_INPUT");
  const {
    environment, tenantId, caseId, currentState, requestedState, category,
    relatedIncidentIds, evidenceIds, humanActor, ownerId
  } = input;

  if (environment !== "preview") return fail("ENVIRONMENT_NOT_ALLOWED");
  if (typeof tenantId !== "string" || !tenantId.trim() ||
      typeof caseId !== "string" || !caseId.trim()) return fail("INVALID_SCOPE");
  if (!STATES.has(currentState) || !STATES.has(requestedState)) return fail("INVALID_STATE");
  if (!CATEGORIES.has(category)) return fail("INVALID_CATEGORY");
  if (!Array.isArray(relatedIncidentIds) || !Array.isArray(evidenceIds)) return fail("INVALID_REFERENCES");
  const refs = [...relatedIncidentIds, ...evidenceIds];
  if (refs.some(value => typeof value !== "string" || !value.trim())) return fail("INVALID_REFERENCES");
  if (new Set(relatedIncidentIds).size !== relatedIncidentIds.length ||
      new Set(evidenceIds).size !== evidenceIds.length) return fail("DUPLICATE_REFERENCES");
  if (typeof humanActor !== "boolean") return fail("HUMAN_ACTOR_REQUIRED");
  if (currentState === requestedState) return fail("NO_OP");

  const allowed = TRANSITIONS.get(currentState);
  if (!allowed?.has(requestedState)) return fail("TRANSITION_NOT_ALLOWED");
  if (["TRIAGED", "INVESTIGATING", "RESOLVED", "CLOSED", "REOPENED"].includes(requestedState) &&
      (typeof ownerId !== "string" || !ownerId.trim())) return fail("OWNER_REQUIRED");
  if (HUMAN_REVIEW_CATEGORIES.has(category) && !humanActor) return fail("HUMAN_REVIEW_REQUIRED");
  if (["RESOLVED", "CLOSED"].includes(requestedState) && evidenceIds.length === 0) return fail("EVIDENCE_REQUIRED");
  if (requestedState === "CLOSED" && !humanActor) return fail("HUMAN_REVIEW_REQUIRED");
  if (requestedState === "REOPENED" && !humanActor) return fail("HUMAN_REVIEW_REQUIRED");

  return {
    ok: true,
    reason: "POLICY_ALLOWED",
    ownerAssigned: true,
    executionAllowed: false
  };
}

globalThis.ProcheliaNexusQualityCase = Object.freeze({ evaluate });
