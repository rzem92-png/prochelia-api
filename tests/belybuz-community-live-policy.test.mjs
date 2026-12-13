import test from "node:test";
import assert from "node:assert/strict";
import { validateLiveCommunityConfig, evaluateLiveAdmission, COMMUNITY_FOCI } from "../src/belybuz/community-live-policy.js";
const base = {
  community_focus: "LGBTQIA_PLUS", audience_mode: "COMMUNITY_OPT_IN",
  moderation_enabled: true, reporting_enabled: true, appeals_enabled: true,
  collect_identity_data: false, infer_sensitive_identity: false,
  identity_verification: "NONE", recording_default: false,
  age_policy: "ALL_AGES", admission_rules: ["CODE_OF_CONDUCT", "ACCOUNT_SAFETY"]
};
test("community focus labels do not assert participant identity", () => {
  for (const focus of COMMUNITY_FOCI) assert.equal(validateLiveCommunityConfig({ ...base, community_focus: focus }).ok, true);
});
test("valid opt-in LIVE admits by voluntary choice without storing identity", () => {
  const result = evaluateLiveAdmission(base, { communityOptIn: true });
  assert.equal(result.allowed, true);
  assert.equal(result.privacy.identityAttributeRequired, false);
  assert.equal(result.privacy.identityAttributeStored, false);
});
test("community opt-in is not proof of sexuality or gender identity", () => {
  const result = evaluateLiveAdmission(base, { communityOptIn: false });
  assert.equal(result.allowed, false);
  assert.equal(result.reason, "VOLUNTARY_COMMUNITY_OPT_IN_REQUIRED");
});
test("protected-trait admission rules are rejected", () => {
  const result = validateLiveCommunityConfig({ ...base, admission_rules: ["SEX", "SEXUAL_ORIENTATION", "GENDER_IDENTITY"] });
  assert.equal(result.ok, false);
  assert.ok(result.errors.includes("PROTECTED_TRAIT_ADMISSION_RULE_FORBIDDEN"));
});
test("medical, biometric and identity checks are never accepted", () => {
  assert.equal(validateLiveCommunityConfig({ ...base, identity_verification: "MEDICAL" }).ok, false);
  assert.equal(validateLiveCommunityConfig({ ...base, collect_identity_data: true }).ok, false);
  assert.equal(validateLiveCommunityConfig({ ...base, infer_sensitive_identity: true }).ok, false);
  assert.equal(validateLiveCommunityConfig({ ...base, medical_document: true }).ok, false);
});
test("moderation, reporting and appeals are mandatory", () => {
  assert.equal(validateLiveCommunityConfig({ ...base, moderation_enabled: false }).ok, false);
  assert.equal(validateLiveCommunityConfig({ ...base, reporting_enabled: false }).ok, false);
  assert.equal(validateLiveCommunityConfig({ ...base, appeals_enabled: false }).ok, false);
});
test("recording must be disabled by default", () => {
  assert.equal(validateLiveCommunityConfig({ ...base, recording_default: true }).ok, false);
});
test("adult-only LIVE requires an age gate, not identity proof", () => {
  const adults = { ...base, age_policy: "ADULTS_ONLY" };
  assert.equal(evaluateLiveAdmission(adults, { communityOptIn: true }).reason, "AGE_GATE_REQUIRED");
  assert.equal(evaluateLiveAdmission(adults, { communityOptIn: true, ageGatePassed: true }).allowed, true);
});
test("host approval is moderation, never identity verification", () => {
  const invite = { ...base, audience_mode: "HOST_APPROVED" };
  assert.equal(evaluateLiveAdmission(invite, {}).reason, "HOST_APPROVAL_REQUIRED");
  assert.equal(evaluateLiveAdmission(invite, { hostApproval: true }).allowed, true);
});
test("account safety restrictions apply equally to every community", () => {
  assert.equal(evaluateLiveAdmission(base, { communityOptIn: true, accountSafetyBlocked: true }).reason, "ACCOUNT_SAFETY_RESTRICTION");
});
test("invalid configuration fails closed", () => {
  assert.equal(evaluateLiveAdmission({ ...base, community_focus: "UNKNOWN" }, { communityOptIn: true }).reason, "CONFIG_INVALID");
  assert.equal(validateLiveCommunityConfig(null).ok, false);
});
