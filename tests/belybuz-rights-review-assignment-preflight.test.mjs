import test from "node:test";
import assert from "node:assert/strict";
import { creatorDataRightsReviewAssignmentPreflight } from "../src/belybuz/orbit/creator-data-rights-review-assignment-preflight.js";

const expectedRootKeys = ["request", "identity", "policy", "assignment", "reviewer", "scope", "nowMs"];


const H = n => String(n).padStart(64, "0");
function validAssignmentInput() {
  const request = {
    requestId:"req-1",subjectId:"subject-1",tenantId:"tenant-1",subjectType:"individual",actorId:"actor-1",verifierId:"verifier-1",rightType:"access",status:"review_pending",
    requestFingerprint:H(1),identityProofFingerprint:H(2),policyId:"policy-1",policyFingerprint:H(3),jurisdiction:"FR",receivedAtMs:1000,deadlineAtMs:10_000_000,
    inventorySummaryFingerprint:H(4),inventoryCount:2,reviewRequired:true,policyVersion:"v1",purpose:"creator_data_rights_request_preflight"
  };
  const identity = {
    subjectId:"subject-1",tenantId:"tenant-1",actorId:"actor-1",verifierId:"verifier-1",verifierRole:"privacy_officer",verificationStatus:"verified",
    method:"reauthenticated_session",proofFingerprint:H(2),verifiedAtMs:1000,expiresAtMs:500_000,representativeAuthorized:false,representativeFingerprint:null,conflictFree:true
  };
  const policy = {
    policyId:"policy-1",version:"v1",fingerprint:H(3),jurisdiction:"FR",active:true,reviewRequired:true,allowedRights:["access"],maxResponseDays:90,
    dataClassAllowlist:["account","profile"],expiresAtMs:500_000
  };
  const reviewer = {
    reviewerId:"reviewer-1",userId:"reviewer-1",tenantId:"tenant-1",role:"privacy_officer",status:"active",authorizationFingerprint:H(7),
    authorizationObservedAtMs:1000,authorizationExpiresAtMs:400_000,conflictFingerprint:H(6),conflictFree:true
  };
  const assignment = {
    assignmentId:"assign-1",requestId:"req-1",subjectId:"subject-1",tenantId:"tenant-1",actorId:"actor-1",reviewerId:"reviewer-1",reviewerRole:"privacy_officer",status:"assigned",
    assignmentFingerprint:H(5),requestFingerprint:H(1),policyFingerprint:H(3),identityProofFingerprint:H(2),inventorySummaryFingerprint:H(4),inventoryCount:2,rightType:"access",
    deadlineAtMs:10_000_000,assignedAtMs:1100,expiresAtMs:300_000,conflictFingerprint:H(6),conflictFree:true
  };
  return {
    request,identity,policy,assignment,reviewer,
    scope:{assignmentId:"assign-1",requestId:"req-1",subjectId:"subject-1",tenantId:"tenant-1",actorId:"actor-1",purpose:"creator_data_rights_review_assignment_preflight"},
    nowMs:1600
  };
}

function completeRoot(overrides = {}) {
  return {
    request: {},
    identity: {},
    policy: {},
    assignment: {},
    reviewer: {},
    scope: {},
    nowMs: 1_000,
    ...overrides
  };
}

function assertBlocked(input, code) {
  const result = creatorDataRightsReviewAssignmentPreflight(input);
  assert.equal(result.outcome, "blocked");
  assert.equal(result.code, code);
  assert.equal(result.preflightValid, undefined);
  assert.equal(result.executionAllowed, undefined);
}

test("blocks null and primitive roots", () => {
  for (const input of [null, undefined, 0, 1, true, "request", Symbol("request")]) {
    assertBlocked(input, "INPUT_SHAPE");
  }
});

test("blocks arrays and objects with missing or additional root keys", () => {
  assertBlocked([], "INPUT_SHAPE");
  const missing = completeRoot();
  delete missing.scope;
  assertBlocked(missing, "INPUT_SHAPE");
  assertBlocked({ ...completeRoot(), unexpected: true }, "INPUT_SHAPE");
});

test("blocks inherited root records", () => {
  const inherited = Object.assign(Object.create({ inherited: true }), completeRoot());
  assertBlocked(inherited, "INPUT_SHAPE");
});

test("blocks root accessors instead of invoking them", () => {
  const input = completeRoot();
  Object.defineProperty(input, "scope", {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error("getter must not execute");
    }
  });
  assertBlocked(input, "INPUT_SHAPE");
});

test("blocks proxy roots whose reflection traps throw", () => {
  const input = new Proxy(completeRoot(), {
    ownKeys() {
      throw new Error("hostile ownKeys");
    }
  });
  assertBlocked(input, "INPUT_SHAPE");
});

test("blocks malformed nested records after validating the exact root shape", () => {
  assertBlocked(completeRoot(), "SHAPE_INVALID");
  for (const key of expectedRootKeys.slice(0, -1)) {
    assertBlocked(completeRoot({ [key]: null }), "SHAPE_INVALID");
  }
});

test("blocks arrays used as nested records", () => {
  assertBlocked(completeRoot({ request: [] }), "SHAPE_INVALID");
  assertBlocked(completeRoot({ identity: [] }), "SHAPE_INVALID");
  assertBlocked(completeRoot({ policy: [] }), "SHAPE_INVALID");
  assertBlocked(completeRoot({ assignment: [] }), "SHAPE_INVALID");
  assertBlocked(completeRoot({ reviewer: [] }), "SHAPE_INVALID");
  assertBlocked(completeRoot({ scope: [] }), "SHAPE_INVALID");
});

test("never upgrades a shape-only candidate into review or fulfilment authority", () => {
  const result = creatorDataRightsReviewAssignmentPreflight(completeRoot());
  assert.deepEqual(result, { outcome: "blocked", code: "SHAPE_INVALID" });
});

test("blocks nested records with unexpected keys or non-plain prototypes", () => {
  assertBlocked(completeRoot({ request: { unexpected: true } }), "SHAPE_INVALID");
  assertBlocked(completeRoot({ request: Object.assign(Object.create({ inherited: true }), {}) }), "SHAPE_INVALID");
});

test("blocks nested accessors without invoking them", () => {
  const requestKeys = ["requestId", "subjectId", "tenantId", "subjectType", "actorId", "verifierId", "rightType", "status", "requestFingerprint", "identityProofFingerprint", "policyId", "policyFingerprint", "jurisdiction", "receivedAtMs", "deadlineAtMs", "inventorySummaryFingerprint", "inventoryCount", "reviewRequired", "policyVersion", "purpose"];
  const request = Object.fromEntries(requestKeys.map(key => [key, null]));
  Object.defineProperty(request, "requestId", {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error("nested getter must not execute");
    }
  });
  assertBlocked(completeRoot({ request }), "SHAPE_INVALID");
});

test("blocks nested proxy reflection traps without throwing", () => {
  const request = new Proxy({}, {
    ownKeys() {
      throw new Error("nested hostile ownKeys");
    }
  });
  assertBlocked(completeRoot({ request }), "SHAPE_INVALID");
});


test("accepts a fully bound reviewer assignment as preflight only", () => {
  const result = creatorDataRightsReviewAssignmentPreflight(validAssignmentInput());
  assert.equal(result.outcome, "creator_data_rights_review_assignment_preflight_valid");
  assert.equal(result.preflightValid, true);
  assert.equal(result.reviewerAssigned, true);
  assert.equal(result.assignmentAuthorityVerified, false);
  assert.equal(result.conflictsVerified, false);
  assert.equal(result.reviewStarted, false);
  assert.equal(result.reviewCompleted, false);
  assert.equal(result.rightsDecisionMade, false);
  assert.equal(result.rightsFulfilled, false);
  assert.equal(result.dataExported, false);
  assert.equal(result.dataChanged, false);
  assert.equal(result.dataDeleted, false);
  assert.equal(result.executionAllowed, false);
});

