import test from "node:test";
import assert from "node:assert/strict";
import { creatorDataRightsReviewRecommendationPreflight } from "../src/belybuz/orbit/creator-data-rights-review-recommendation-preflight.js";

const ROOT_KEYS = ["request", "identity", "policy", "assignment", "reviewer", "start", "access", "manifest", "review", "proposal", "scope", "nowMs"];


const H = n => String(n).padStart(64, "0");
function validRecommendationInput() {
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
  const assignment = {
    assignmentId:"assign-1",requestId:"req-1",subjectId:"subject-1",tenantId:"tenant-1",actorId:"actor-1",reviewerId:"reviewer-1",reviewerRole:"privacy_officer",status:"assigned",
    assignmentFingerprint:H(5),requestFingerprint:H(1),policyFingerprint:H(3),identityProofFingerprint:H(2),inventorySummaryFingerprint:H(4),inventoryCount:2,rightType:"access",
    deadlineAtMs:10_000_000,assignedAtMs:1100,expiresAtMs:300_000,conflictFingerprint:H(6),conflictFree:true
  };
  const reviewer = {
    reviewerId:"reviewer-1",userId:"reviewer-1",tenantId:"tenant-1",role:"privacy_officer",status:"active",authorizationFingerprint:H(7),
    authorizationObservedAtMs:1000,authorizationExpiresAtMs:400_000,conflictFingerprint:H(6),conflictFree:true
  };
  const start = {
    startId:"start-1",assignmentId:"assign-1",requestId:"req-1",subjectId:"subject-1",tenantId:"tenant-1",actorId:"actor-1",reviewerId:"reviewer-1",
    requestFingerprint:H(1),assignmentFingerprint:H(5),identityProofFingerprint:H(2),policyFingerprint:H(3),inventorySummaryFingerprint:H(4),rightType:"access",policyVersion:"v1",
    status:"prepared",startFingerprint:H(8),nonceFingerprint:H(9),idempotencyFingerprint:H(10),attemptNumber:1,attemptCount:0,requestedAtMs:1200,expiresAtMs:2000
  };
  const access = {
    accessId:"access-1",startId:"start-1",assignmentId:"assign-1",requestId:"req-1",subjectId:"subject-1",tenantId:"tenant-1",reviewerId:"reviewer-1",
    requestFingerprint:H(1),assignmentFingerprint:H(5),startFingerprint:H(8),identityProofFingerprint:H(2),policyFingerprint:H(3),inventorySummaryFingerprint:H(4),
    requestedDataClasses:["account","profile"],requestedRecordCount:2,maxRecordCount:2,purpose:"rights_review_scoped_evidence_access",status:"prepared",
    accessFingerprint:H(11),nonceFingerprint:H(12),idempotencyFingerprint:H(13),requestedAtMs:1300,expiresAtMs:1900
  };
  const manifest = {
    manifestId:"manifest-1",accessId:"access-1",startId:"start-1",assignmentId:"assign-1",requestId:"req-1",subjectId:"subject-1",tenantId:"tenant-1",reviewerId:"reviewer-1",
    requestFingerprint:H(1),accessFingerprint:H(11),inventorySummaryFingerprint:H(4),recordFingerprints:[H(14),H(15)],recordClasses:["account","profile"],recordCount:2,
    dataClassCount:2,purpose:"rights_review_scoped_evidence_access",status:"prepared",manifestFingerprint:H(16),createdAtMs:1400,expiresAtMs:1800
  };
  const review = {
    reviewId:"review-1",assignmentId:"assign-1",startId:"start-1",accessId:"access-1",manifestId:"manifest-1",requestId:"req-1",subjectId:"subject-1",tenantId:"tenant-1",reviewerId:"reviewer-1",
    requestFingerprint:H(1),assignmentFingerprint:H(5),startFingerprint:H(8),accessFingerprint:H(11),manifestFingerprint:H(16),evidenceFingerprints:[H(14)],
    recommendation:"recommend_fulfil",reasonCode:"records_found",rationaleFingerprint:H(17),status:"completed",reviewFingerprint:H(18),policyVersion:"v1",
    startedAtMs:1400,completedAtMs:1500,expiresAtMs:1700
  };
  const proposal = {
    proposalId:"proposal-1",reviewId:"review-1",requestId:"req-1",subjectId:"subject-1",tenantId:"tenant-1",reviewerId:"reviewer-1",rightType:"access",
    recommendation:"recommend_fulfil",reasonCode:"records_found",rationaleFingerprint:H(17),evidenceFingerprint:H(18),requestFingerprint:H(1),assignmentFingerprint:H(5),
    reviewFingerprint:H(18),policyFingerprint:H(3),status:"pending_decision",proposedAtMs:1500,expiresAtMs:1700,policyVersion:"v1"
  };
  return {
    request,identity,policy,assignment,reviewer,start,access,manifest,review,proposal,
    scope:{proposalId:"proposal-1",reviewId:"review-1",requestId:"req-1",subjectId:"subject-1",tenantId:"tenant-1",reviewerId:"reviewer-1",purpose:"creator_data_rights_review_recommendation_preflight"},
    nowMs:1600
  };
}

function root(overrides = {}) {
  return {
    request: {},
    identity: {},
    policy: {},
    assignment: {},
    reviewer: {},
    start: {},
    access: {},
    manifest: {},
    review: {},
    proposal: {},
    scope: {},
    nowMs: 1_000,
    ...overrides
  };
}

function blocked(input, code) {
  const result = creatorDataRightsReviewRecommendationPreflight(input);
  assert.equal(result.outcome, "blocked");
  assert.equal(result.code, code);
  assert.equal(result.executionAllowed, undefined);
  assert.equal(result.decisionFinalized, undefined);
}

test("blocks null, primitives and arrays at the root", () => {
  for (const input of [null, undefined, 0, true, "proposal", Symbol("proposal"), []]) {
    blocked(input, "INPUT_SHAPE");
  }
});

test("blocks missing and unexpected root keys", () => {
  const missing = root();
  delete missing.proposal;
  blocked(missing, "INPUT_SHAPE");
  blocked({ ...root(), unexpected: true }, "INPUT_SHAPE");
});

test("blocks inherited root records and accessors", () => {
  const inherited = Object.assign(Object.create({ inherited: true }), root());
  blocked(inherited, "INPUT_SHAPE");
  const accessor = root();
  Object.defineProperty(accessor, "scope", {
    enumerable: true,
    get() {
      throw new Error("scope getter must not execute");
    }
  });
  blocked(accessor, "INPUT_SHAPE");
});

test("blocks hostile root proxy reflection traps", () => {
  const hostile = new Proxy(root(), {
    ownKeys() {
      throw new Error("hostile root ownKeys");
    }
  });
  blocked(hostile, "INPUT_SHAPE");
});

test("blocks incomplete nested snapshots", () => {
  blocked(root(), "SHAPE_INVALID");
  for (const key of ROOT_KEYS.slice(0, -1)) {
    blocked(root({ [key]: null }), "SHAPE_INVALID");
  }
});

test("blocks arrays substituted for nested snapshot records", () => {
  for (const key of ROOT_KEYS.slice(0, -1)) {
    blocked(root({ [key]: [] }), "SHAPE_INVALID");
  }
});

test("blocks nested proxy reflection traps", () => {
  const request = new Proxy({}, {
    ownKeys() {
      throw new Error("hostile nested ownKeys");
    }
  });
  blocked(root({ request }), "SHAPE_INVALID");
});

test("never turns an incomplete proposal into a decision or execution", () => {
  assert.deepEqual(
    creatorDataRightsReviewRecommendationPreflight(root()),
    { outcome: "blocked", code: "SHAPE_INVALID" }
  );
});

test("accepts a fully bound proposal as preflight only, without final decision or execution", () => {
  const result = creatorDataRightsReviewRecommendationPreflight(validRecommendationInput());
  assert.equal(result.outcome, "creator_data_rights_review_recommendation_preflight_valid", JSON.stringify(result));
  assert.equal(result.preflightValid, true);
  assert.equal(result.recommendationPrepared, true);
  assert.equal(result.decisionMade, false);
  assert.equal(result.decisionFinalized, false);
  assert.equal(result.rightsFulfilled, false);
  assert.equal(result.dataExported, false);
  assert.equal(result.dataChanged, false);
  assert.equal(result.dataDeleted, false);
  assert.equal(result.paymentAuthorized, false);
  assert.equal(result.executionAllowed, false);
});

