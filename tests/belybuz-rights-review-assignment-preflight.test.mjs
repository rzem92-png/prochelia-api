import test from "node:test";
import assert from "node:assert/strict";
import { creatorDataRightsReviewAssignmentPreflight } from "../src/belybuz/orbit/creator-data-rights-review-assignment-preflight.js";

const expectedRootKeys = ["request", "identity", "policy", "assignment", "reviewer", "scope", "nowMs"];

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

