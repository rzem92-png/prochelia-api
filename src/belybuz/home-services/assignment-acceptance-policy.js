const REQUIRED_CHECKS = Object.freeze([
  { type: "SKILL", scope: "service" },
  { type: "INSURANCE", scope: "*" },
  { type: "IDENTITY", scope: "*" },
  { type: "RIGHT_TO_WORK", scope: "*" }
]);

const ALLOWED_ACTOR_ROLES = new Set(["INTERVENANT"]);

function plainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function nonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0 && value === value.trim();
}

function validDate(value) {
  if (typeof value !== "string" || !value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

function latestCheck(checks, tenantId, providerId, type, scope) {
  const candidates = checks.filter((check) => plainObject(check)
    && check.organization_id === tenantId
    && check.provider_user_id === providerId
    && check.check_type === type
    && check.scope_code === scope);
  if (candidates.some((check) => validDate(check.checked_at) === null)) return null;
  candidates.sort((a, b) => {
    const byDate = validDate(b.checked_at) - validDate(a.checked_at);
    return byDate || String(b.id || "").localeCompare(String(a.id || ""));
  });
  return candidates[0] || null;
}

/**
 * Pure policy gate for a provider accepting a proposed Home Services assignment.
 * The caller must load all records using tenant-scoped server-side queries.
 * This function performs no I/O and never changes business state.
 */
export function evaluateAssignmentAcceptance(input, now = new Date()) {
  if (!plainObject(input) || !(now instanceof Date) || !Number.isFinite(now.getTime())) {
    return { allowed: false, reason: "INVALID_INPUT" };
  }

  const { assignment, request, quote, membership, actor, providerChecks, competingAssignments = [] } = input;
  if (![assignment, request, quote, membership, actor].every(plainObject)
      || !Array.isArray(providerChecks) || !Array.isArray(competingAssignments)) {
    return { allowed: false, reason: "REQUIRED_RECORDS_MISSING" };
  }

  const tenantId = assignment.organization_id;
  const providerId = assignment.provider_user_id;
  if (![tenantId, providerId, assignment.id, assignment.request_id].every(nonEmpty)
      || !nonEmpty(request.organization_id) || !nonEmpty(request.id)
      || !nonEmpty(actor.user_id) || !nonEmpty(membership.organization_id)
      || !nonEmpty(membership.user_id)) {
    return { allowed: false, reason: "TENANT_AND_IDENTITY_SCOPE_REQUIRED" };
  }

  if (request.organization_id !== tenantId || request.id !== assignment.request_id
      || quote.organization_id !== tenantId || quote.request_id !== request.id
      || membership.organization_id !== tenantId || membership.user_id !== providerId
      || actor.user_id !== providerId) {
    return { allowed: false, reason: "TENANT_OR_RESOURCE_MISMATCH" };
  }

  if (!ALLOWED_ACTOR_ROLES.has(actor.role) || membership.role !== "INTERVENANT"
      || membership.status !== "ACTIVE") {
    return { allowed: false, reason: "ACTIVE_PROVIDER_MEMBERSHIP_REQUIRED" };
  }
  if (assignment.status !== "PROPOSED") {
    return { allowed: false, reason: "ASSIGNMENT_NOT_PROPOSED" };
  }
  if (request.status !== "ACCEPTED" || request.safety_review_status !== "CLEARED") {
    return { allowed: false, reason: "REQUEST_NOT_CLEARED_AND_ACCEPTED" };
  }
  if (quote.id !== assignment.quote_id || quote.status !== "ACCEPTED") {
    return { allowed: false, reason: "ACCEPTED_QUOTE_REQUIRED" };
  }

  const alreadyAccepted = competingAssignments.some((other) => plainObject(other)
    && other.organization_id === tenantId
    && other.request_id === request.id
    && other.id !== assignment.id
    && other.status === "ACCEPTED");
  if (alreadyAccepted) return { allowed: false, reason: "REQUEST_ALREADY_ASSIGNED" };

  const evidence = [];
  for (const requirement of REQUIRED_CHECKS) {
    const scope = requirement.scope === "service" ? request.service_code : requirement.scope;
    if (!nonEmpty(scope)) return { allowed: false, reason: "SERVICE_SCOPE_REQUIRED" };
    const latest = latestCheck(providerChecks, tenantId, providerId, requirement.type, scope);
    const expiry = latest ? validDate(latest.expires_at) : null;
    const expiryDay = expiry === null ? null : new Date(expiry).toISOString().slice(0, 10);
    const today = now.toISOString().slice(0, 10);
    const outcomeAllowed = latest && (latest.outcome === "PASS"
      || (requirement.type === "RIGHT_TO_WORK" && latest.outcome === "NOT_APPLICABLE"));
    if (!latest || !outcomeAllowed || expiryDay === null || expiryDay < today) {
      return {
        allowed: false,
        reason: "PROVIDER_CHECK_INVALID_OR_EXPIRED",
        failed_check: requirement.type
      };
    }
    evidence.push({ type: requirement.type, scope, check_id: latest.id, outcome: latest.outcome });
  }

  return { allowed: true, reason: "ELIGIBLE", evidence };
}

export const HOME_SERVICES_ASSIGNMENT_CHECKS = REQUIRED_CHECKS;
