import test from "node:test";
import assert from "node:assert/strict";
import { validateLiveCommunityConfig, evaluateLiveAdmission, COMMUNITY_FOCI, validateOptionalIdentityDisplay, PRONOUN_OPTIONS, GENDER_IDENTITY_OPTIONS, GENDER_EXPRESSION_OPTIONS } from "../src/belybuz/community-live-policy.js";
const base = {
  community_focus: "LGBTQIA_PLUS", audience_mode: "COMMUNITY_OPT_IN",
  moderation_enabled: true, reporting_enabled: true, appeals_enabled: true,
  collect_identity_data: false, infer_sensitive_identity: false,
  identity_verification: "NONE", recording_default: false,
  age_policy: "ALL_AGES", admission_rules: ["CODE_OF_CONDUCT", "ACCOUNT_SAFETY"]
};
test("community focus labels do not assert participant identity", () => {
  for (const focus of COMMUNITY_FOCI) { const audience_mode = focus === "OPEN_ALL" ? "OPEN" : "COMMUNITY_OPT_IN"; assert.equal(validateLiveCommunityConfig({ ...base, community_focus: focus, audience_mode }).ok, true); }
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

test("inclusive pronouns include iel and allow multiple or no pronouns", () => {
  assert.ok(PRONOUN_OPTIONS.includes("IEL"));
  assert.equal(validateOptionalIdentityDisplay({ pronouns: ["IEL"], visibility: "PUBLIC" }).ok, true);
  assert.equal(validateOptionalIdentityDisplay({ pronouns: ["NONE"] }).ok, true);
  assert.equal(validateOptionalIdentityDisplay(null).ok, true);
});
test("non-binary, agender, genderfluid and other identities are supported", () => {
  for (const identity of ["NON_BINARY", "AGENDER", "GENDERFLUID", "BIGENDER", "PANGENDER", "GENDERQUEER", "QUESTIONING"]) {
    assert.ok(GENDER_IDENTITY_OPTIONS.includes(identity));
    assert.equal(validateOptionalIdentityDisplay({ genderIdentity: identity }).ok, true);
  }
});
test("gender expression is separate from gender identity", () => {
  for (const expression of GENDER_EXPRESSION_OPTIONS) {
    assert.equal(validateOptionalIdentityDisplay({ genderExpression: expression }).ok, true);
  }
});
test("custom self-description is bounded and visibility defaults to private", () => {
  const result = validateOptionalIdentityDisplay({ customPronouns: "iel / elle", customGenderIdentity: "ma description" });
  assert.equal(result.ok, true);
  assert.equal(result.value.visibility, "PRIVATE");
  assert.equal(validateOptionalIdentityDisplay({ customGenderIdentity: "x".repeat(81) }).ok, false);
});
test("intersex is not conflated with gender identity", () => {
  const result = validateOptionalIdentityDisplay({ intersex: true });
  assert.equal(result.ok, false);
  assert.ok(result.errors.includes("INTERSEX_IS_NOT_A_GENDER_IDENTITY_FIELD"));
});
test("invalid pronouns, identity and visibility are rejected", () => {
  assert.equal(validateOptionalIdentityDisplay({ pronouns: ["INVALID"] }).ok, false);
  assert.equal(validateOptionalIdentityDisplay({ genderIdentity: "INVALID" }).ok, false);
  assert.equal(validateOptionalIdentityDisplay({ visibility: "EVERYONE_EVERYWHERE" }).ok, false);
});
