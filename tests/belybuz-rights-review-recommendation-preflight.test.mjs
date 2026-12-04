import test from "node:test";
import assert from "node:assert/strict";
import { creatorDataRightsReviewRecommendationPreflight } from "../src/belybuz/orbit/creator-data-rights-review-recommendation-preflight.js";

const ROOT_KEYS = ["request", "identity", "policy", "assignment", "reviewer", "start", "access", "manifest", "review", "proposal", "scope", "nowMs"];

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
