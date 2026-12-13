import test from "node:test";
import assert from "node:assert/strict";
import { evaluateFairTreatmentDecision } from "../src/belybuz/zero-discrimination-policy.js";

const valid = {
  decisionType: "DISCOVERY",
  featureSignals: ["content_quality", "viewer_choice", "safety_status"],
  reasonCode: "TECHNICAL_ELIGIBILITY",
  action: "NO_ADVERSE_ACTION",
  humanReview: false,
  appealAvailable: true
};

test("allows a neutral, behavior-based decision with appeal", () => {
  assert.equal(evaluateFairTreatmentDecision(valid).allowedByPolicy, true);
});

test("blocks direct protected-trait signals and namespaced variants", () => {
  for (const signal of ["gender_identity", "race:derived", "pronouns.custom", "intersex"]) {
    const result = evaluateFairTreatmentDecision({ ...valid, featureSignals: [signal] });
    assert.equal(result.allowedByPolicy, false);
    assert.ok(result.errors.includes("PROTECTED_TRAIT_SIGNAL_FORBIDDEN"));
  }
});

test("requires human review and appeal for high-impact actions", () => {
  const result = evaluateFairTreatmentDecision({
    ...valid, action: "PERMANENT_BAN", humanReview: false, appealAvailable: false
  });
  assert.deepEqual(result.errors, ["HUMAN_REVIEW_REQUIRED", "ACCESSIBLE_APPEAL_REQUIRED"]);
});

test("requires a behavior-based reason code", () => {
  const result = evaluateFairTreatmentDecision({ ...valid, reasonCode: "USER_IS_UNPOPULAR" });
  assert.ok(result.errors.includes("NON_BEHAVIORAL_REASON_REQUIRED"));
});

test("requires accessibility accommodation review when requested", () => {
  const result = evaluateFairTreatmentDecision({
    ...valid, accommodationRequested: true, accommodationConsidered: false
  });
  assert.ok(result.errors.includes("ACCESSIBILITY_ACCOMMODATION_REVIEW_REQUIRED"));
});

test("does not return protected trait values", () => {
  const result = evaluateFairTreatmentDecision({ ...valid, featureSignals: ["religion"] });
  assert.equal(result.protectedTraitValuesReturned, false);
  assert.equal(Object.hasOwn(result, "protectedTraits"), false);
});

test("fails closed on unreviewed or malformed feature signals", () => {
  const unknown = evaluateFairTreatmentDecision({ ...valid, featureSignals: ["creator_popularity"] });
  assert.ok(unknown.errors.includes("UNREVIEWED_FEATURE_SIGNAL_FORBIDDEN"));
  const malformed = evaluateFairTreatmentDecision({ ...valid, featureSignals: ["content_quality", 7] });
  assert.ok(malformed.errors.includes("INVALID_FEATURE_SIGNALS"));
});

test("blocks protected traits embedded inside composite feature names", () => {
  const result = evaluateFairTreatmentDecision({
    ...valid, featureSignals: ["profile_gender_identity_score"]
  });
  assert.ok(result.errors.includes("PROTECTED_TRAIT_SIGNAL_FORBIDDEN"));
});
