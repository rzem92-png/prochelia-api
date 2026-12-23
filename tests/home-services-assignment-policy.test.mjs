import test from "node:test";
import assert from "node:assert/strict";
import { evaluateAssignmentAcceptance } from "../src/belybuz/home-services/assignment-acceptance-policy.js";

const NOW = new Date("2026-12-23T12:00:00.000Z");

function fixture(overrides = {}) {
  const base = {
    assignment: {
      id: "assignment-1", organization_id: "tenant-a", request_id: "request-1",
      quote_id: "quote-1", provider_user_id: "provider-1", status: "PROPOSED"
    },
    request: {
      id: "request-1", organization_id: "tenant-a", service_code: "CLEANING",
      status: "ACCEPTED", safety_review_status: "CLEARED"
    },
    quote: {
      id: "quote-1", organization_id: "tenant-a", request_id: "request-1", status: "ACCEPTED"
    },
    membership: {
      organization_id: "tenant-a", user_id: "provider-1", role: "PROVIDER", status: "active"
    },
    actor: { user_id: "provider-1", role: "PROVIDER" },
    providerChecks: [
      check("skill-pass", "SKILL", "CLEANING", "PASS"),
      check("insurance-pass", "INSURANCE", "*", "PASS"),
      check("identity-pass", "IDENTITY", "*", "PASS"),
      check("work-pass", "RIGHT_TO_WORK", "*", "PASS")
    ],
    competingAssignments: []
  };
  return { ...base, ...overrides };
}

function check(id, type, scope, outcome, checkedAt = "2026-12-20T10:00:00.000Z", expiresAt = "2027-01-20T10:00:00.000Z") {
  return {
    id, organization_id: "tenant-a", provider_user_id: "provider-1",
    check_type: type, scope_code: scope, outcome,
    checked_at: checkedAt, created_at: checkedAt, expires_at: expiresAt
  };
}

test("eligible provider may accept a proposed assignment with all current scoped checks", () => {
  const result = evaluateAssignmentAcceptance(fixture(), NOW);
  assert.equal(result.allowed, true);
  assert.equal(result.reason, "ELIGIBLE");
  assert.deepEqual(result.evidence.map((item) => item.type), ["SKILL", "INSURANCE", "IDENTITY", "RIGHT_TO_WORK"]);
});

test("suspension before acceptance blocks the provider", () => {
  const input = fixture({ membership: { ...fixture().membership, status: "suspended" } });
  assert.equal(evaluateAssignmentAcceptance(input, NOW).reason, "ACTIVE_PROVIDER_MEMBERSHIP_REQUIRED");
});

test("a different actor cannot accept on behalf of the proposed provider", () => {
  const input = fixture({ actor: { user_id: "other-provider", role: "PROVIDER" } });
  assert.equal(evaluateAssignmentAcceptance(input, NOW).reason, "TENANT_OR_RESOURCE_MISMATCH");
});

test("a newer failed qualification supersedes an older PASS", () => {
  const input = fixture();
  input.providerChecks.push(check("skill-fail-latest", "SKILL", "CLEANING", "FAIL", "2026-12-22T10:00:00.000Z"));
  assert.deepEqual(evaluateAssignmentAcceptance(input, NOW), {
    allowed: false, reason: "PROVIDER_CHECK_INVALID_OR_EXPIRED", failed_check: "SKILL"
  });
});

test("a generic skill check cannot substitute for the exact service scope", () => {
  const input = fixture();
  input.providerChecks = input.providerChecks.filter((item) => item.check_type !== "SKILL");
  input.providerChecks.push(check("skill-global", "SKILL", "*", "PASS"));
  assert.equal(evaluateAssignmentAcceptance(input, NOW).failed_check, "SKILL");
});

test("expired evidence blocks acceptance", () => {
  const input = fixture();
  input.providerChecks[1] = check("insurance-expired", "INSURANCE", "*", "PASS", "2026-11-01T10:00:00.000Z", "2026-12-01T10:00:00.000Z");
  assert.equal(evaluateAssignmentAcceptance(input, NOW).failed_check, "INSURANCE");
});

test("only RIGHT_TO_WORK may use NOT_APPLICABLE", () => {
  const input = fixture();
  input.providerChecks[3] = check("work-na", "RIGHT_TO_WORK", "*", "NOT_APPLICABLE");
  assert.equal(evaluateAssignmentAcceptance(input, NOW).allowed, true);
  input.providerChecks[1] = check("insurance-na", "INSURANCE", "*", "NOT_APPLICABLE");
  assert.equal(evaluateAssignmentAcceptance(input, NOW).failed_check, "INSURANCE");
});

test("a second accepted assignment for the same request is blocked", () => {
  const input = fixture({
    competingAssignments: [{
      id: "assignment-other", organization_id: "tenant-a",
      request_id: "request-1", status: "ACCEPTED"
    }]
  });
  assert.equal(evaluateAssignmentAcceptance(input, NOW).reason, "REQUEST_ALREADY_ASSIGNED");
});

test("tenant mismatch and unaccepted request or quote fail closed", () => {
  const wrongTenant = fixture({
    membership: { ...fixture().membership, organization_id: "tenant-b" }
  });
  assert.equal(evaluateAssignmentAcceptance(wrongTenant, NOW).reason, "TENANT_OR_RESOURCE_MISMATCH");

  const uncleared = fixture({ request: { ...fixture().request, safety_review_status: "PENDING" } });
  assert.equal(evaluateAssignmentAcceptance(uncleared, NOW).reason, "REQUEST_NOT_CLEARED_AND_ACCEPTED");

  const draftQuote = fixture({ quote: { ...fixture().quote, status: "DRAFT" } });
  assert.equal(evaluateAssignmentAcceptance(draftQuote, NOW).reason, "ACCEPTED_QUOTE_REQUIRED");
});

test("malformed input is rejected without throwing", () => {
  assert.equal(evaluateAssignmentAcceptance(null, NOW).reason, "INVALID_INPUT");
  assert.equal(evaluateAssignmentAcceptance({ assignment: [] }, NOW).reason, "REQUIRED_RECORDS_MISSING");
  assert.equal(evaluateAssignmentAcceptance(fixture(), new Date("invalid")).reason, "INVALID_INPUT");
});


test("expiry date remains valid throughout its UTC calendar day", () => {
  const input = fixture();
  input.providerChecks[1] = check("insurance-expires-today", "INSURANCE", "*", "PASS", "2026-12-20T10:00:00.000Z", "2026-12-23");
  assert.equal(evaluateAssignmentAcceptance(input, NOW).allowed, true);
});

test("malformed newer check history fails closed instead of falling back to an older PASS", () => {
  const input = fixture();
  input.providerChecks.push(check("skill-malformed-latest", "SKILL", "CLEANING", "PASS", "not-a-date"));
  assert.equal(evaluateAssignmentAcceptance(input, NOW).failed_check, "SKILL");
});


test("a later-created row with NULL checked_at supersedes an older PASS and blocks acceptance", () => {
  const input = fixture();
  input.providerChecks.push({
    ...check("skill-pending-later", "SKILL", "CLEANING", "PASS", "2026-12-19T10:00:00.000Z"),
    checked_at: null,
    created_at: "2026-12-22T10:00:00.000Z"
  });
  assert.equal(evaluateAssignmentAcceptance(input, NOW).failed_check, "SKILL");
});

test("equal checked_at timestamps use created_at then id as the canonical SQL tie-break", () => {
  const input = fixture();
  input.providerChecks.push({
    ...check("skill-fail-tie", "SKILL", "CLEANING", "FAIL", "2026-12-20T10:00:00.000Z"),
    created_at: "2026-12-21T10:00:00.000Z"
  });
  assert.equal(evaluateAssignmentAcceptance(input, NOW).failed_check, "SKILL");
});


test("canonical organization membership uses PROVIDER and lowercase active status", () => {
  const legacyRole = fixture({ membership: { ...fixture().membership, role: "INTERVENANT" } });
  assert.equal(evaluateAssignmentAcceptance(legacyRole, NOW).reason, "ACTIVE_PROVIDER_MEMBERSHIP_REQUIRED");

  const legacyStatus = fixture({ membership: { ...fixture().membership, status: "ACTIVE" } });
  assert.equal(evaluateAssignmentAcceptance(legacyStatus, NOW).reason, "ACTIVE_PROVIDER_MEMBERSHIP_REQUIRED");
});
