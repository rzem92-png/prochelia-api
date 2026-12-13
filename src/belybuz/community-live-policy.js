/**
 * BELYBUZ COMMUNITIES — privacy-preserving LIVE access policy.
 * This is a deterministic policy helper, not a complete moderation, age-assurance,
 * identity, or legal-compliance service.
 */
export const COMMUNITY_FOCI = Object.freeze([
  "OPEN_ALL", "LGBTQIA_PLUS", "GAY_MEN", "LESBIAN_WOMEN",
  "BISEXUAL", "TRANS", "NON_BINARY", "ALLIES"
]);
export const AUDIENCE_MODES = Object.freeze(["OPEN", "COMMUNITY_OPT_IN", "HOST_APPROVED"]);
const REQUIRED_TRUE = ["moderation_enabled", "reporting_enabled", "appeals_enabled"];
const FORBIDDEN_ADMISSION_KEYS = new Set([
  "sex", "gender", "gender_identity", "sexual_orientation", "orientation",
  "medical_status", "transition_status", "medical_document", "biometric",
  "identity_document", "proof_of_identity"
]);
function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function hasForbiddenAdmissionRule(value) {
  if (typeof value !== "string") return false;
  const normalized = value.toLowerCase().replace(/[^a-z0-9_]/g, "_");
  return FORBIDDEN_ADMISSION_KEYS.has(normalized);
}
export function validateLiveCommunityConfig(config) {
  const errors = [];
  if (!isPlainObject(config)) return { ok: false, errors: ["CONFIG_OBJECT_REQUIRED"] };
  if (!COMMUNITY_FOCI.includes(config.community_focus)) errors.push("COMMUNITY_FOCUS_INVALID");
  if (!AUDIENCE_MODES.includes(config.audience_mode)) errors.push("AUDIENCE_MODE_INVALID");
  for (const field of REQUIRED_TRUE) {
    if (config[field] !== true) errors.push(field.toUpperCase() + "_REQUIRED");
  }
  if (config.collect_identity_data !== false) errors.push("IDENTITY_DATA_COLLECTION_FORBIDDEN");
  if (config.infer_sensitive_identity !== false) errors.push("SENSITIVE_IDENTITY_INFERENCE_FORBIDDEN");
  if (config.identity_verification !== "NONE") errors.push("IDENTITY_VERIFICATION_FORBIDDEN");
  if (config.recording_default !== false) errors.push("RECORDING_MUST_BE_OFF_BY_DEFAULT");
  if (!["ALL_AGES", "ADULTS_ONLY"].includes(config.age_policy)) errors.push("AGE_POLICY_INVALID");
  if (config.admission_rules !== undefined) {
    if (!Array.isArray(config.admission_rules)) errors.push("ADMISSION_RULES_MUST_BE_ARRAY");
    else for (const rule of config.admission_rules) {
      if (hasForbiddenAdmissionRule(rule)) errors.push("PROTECTED_TRAIT_ADMISSION_RULE_FORBIDDEN");
      else if (!["CODE_OF_CONDUCT", "ACCOUNT_SAFETY", "AGE_POLICY"].includes(rule)) errors.push("ADMISSION_RULE_INVALID");
    }
  }
  if (config.audience_mode === "COMMUNITY_OPT_IN" && config.community_focus === "OPEN_ALL") {
    errors.push("COMMUNITY_OPT_IN_REQUIRES_COMMUNITY_FOCUS");
  }
  for (const key of Object.keys(config)) {
    if (FORBIDDEN_ADMISSION_KEYS.has(key.toLowerCase())) {
      errors.push("PROTECTED_IDENTITY_FIELD_FORBIDDEN");
      break;
    }
  }
  return { ok: errors.length === 0, errors: [...new Set(errors)] };
}
/**
 * communityOptIn is a transient user action and must not be persisted as a
 * sexuality/gender profile attribute. Host approval is never an identity test.
 */
export function evaluateLiveAdmission(config, attempt = {}) {
  const validation = validateLiveCommunityConfig(config);
  if (!validation.ok) return { allowed: false, reason: "CONFIG_INVALID", errors: validation.errors };
  if (config.age_policy === "ADULTS_ONLY" && attempt.ageGatePassed !== true) {
    return { allowed: false, reason: "AGE_GATE_REQUIRED" };
  }
  if (config.audience_mode === "COMMUNITY_OPT_IN" && attempt.communityOptIn !== true) {
    return { allowed: false, reason: "VOLUNTARY_COMMUNITY_OPT_IN_REQUIRED" };
  }
  if (config.audience_mode === "HOST_APPROVED" && attempt.hostApproval !== true) {
    return { allowed: false, reason: "HOST_APPROVAL_REQUIRED" };
  }
  if (attempt.accountSafetyBlocked === true) return { allowed: false, reason: "ACCOUNT_SAFETY_RESTRICTION" };
  return {
    allowed: true,
    reason: "ADMITTED",
    privacy: {
      identityAttributeRequired: false,
      identityAttributeStored: false,
      communityOptInPersistence: "NOT_PERMITTED_BY_THIS_POLICY"
    }
  };
}

/**
 * Optional self-description vocabulary for profile presentation only.
 * These values are sensitive personal data in many jurisdictions. This helper
 * validates a user-selected display preference; it does not persist it or make
 * it available for admission, ranking, targeting, recommendations or sanctions.
 */
export const PRONOUN_OPTIONS = Object.freeze([
  "ELLE", "IL", "IEL", "THEY", "SHE", "HE", "ZE", "CUSTOM", "NONE"
]);
export const GENDER_IDENTITY_OPTIONS = Object.freeze([
  "WOMAN", "MAN", "NON_BINARY", "AGENDER", "GENDERFLUID", "BIGENDER",
  "PANGENDER", "GENDERQUEER", "QUESTIONING", "SELF_DESCRIBED", "NOT_DISCLOSED"
]);
export const GENDER_EXPRESSION_OPTIONS = Object.freeze([
  "FEMININE", "MASCULINE", "ANDROGYNOUS", "NEUTRAL", "FLUID",
  "VARIABLE", "SELF_DESCRIBED", "NOT_DISCLOSED"
]);
export const PROFILE_VISIBILITY_OPTIONS = Object.freeze(["PUBLIC", "COMMUNITY", "PRIVATE"]);

/**
 * Validate optional, user-authored display settings.
 * Null means the member has chosen not to provide a description.
 * Custom text is length-limited and must be rendered as plain text by callers.
 */
export function validateOptionalIdentityDisplay(input) {
  if (input === null || input === undefined) return { ok: true, value: null };
  if (!isPlainObject(input)) return { ok: false, errors: ["DISPLAY_SETTINGS_OBJECT_REQUIRED"] };
  const errors = [];
  const output = {};
  if (input.pronouns !== undefined) {
    if (!Array.isArray(input.pronouns) || input.pronouns.length > 4 ||
        input.pronouns.some(value => !PRONOUN_OPTIONS.includes(value))) {
      errors.push("PRONOUNS_INVALID");
    } else output.pronouns = [...new Set(input.pronouns)];
  }
  if (input.customPronouns !== undefined) {
    if (typeof input.customPronouns !== "string" || input.customPronouns.trim().length > 40) {
      errors.push("CUSTOM_PRONOUNS_INVALID");
    } else output.customPronouns = input.customPronouns.trim();
  }
  if (input.genderIdentity !== undefined) {
    if (!GENDER_IDENTITY_OPTIONS.includes(input.genderIdentity)) errors.push("GENDER_IDENTITY_INVALID");
    else output.genderIdentity = input.genderIdentity;
  }
  if (input.customGenderIdentity !== undefined) {
    if (typeof input.customGenderIdentity !== "string" || input.customGenderIdentity.trim().length > 80) {
      errors.push("CUSTOM_GENDER_IDENTITY_INVALID");
    } else output.customGenderIdentity = input.customGenderIdentity.trim();
  }
  if (input.genderExpression !== undefined) {
    if (!GENDER_EXPRESSION_OPTIONS.includes(input.genderExpression)) errors.push("GENDER_EXPRESSION_INVALID");
    else output.genderExpression = input.genderExpression;
  }
  if (input.visibility !== undefined) {
    if (!PROFILE_VISIBILITY_OPTIONS.includes(input.visibility)) errors.push("PROFILE_VISIBILITY_INVALID");
    else output.visibility = input.visibility;
  }
  if (input.visibility === undefined) output.visibility = "PRIVATE";
  if (input.intersex !== undefined) errors.push("INTERSEX_IS_NOT_A_GENDER_IDENTITY_FIELD");
  const allowed = new Set([
    "pronouns", "customPronouns", "genderIdentity", "customGenderIdentity",
    "genderExpression", "visibility"
  ]);
  if (Object.keys(input).some(key => !allowed.has(key))) errors.push("UNSUPPORTED_DISPLAY_FIELD");
  return errors.length ? { ok: false, errors: [...new Set(errors)] } : { ok: true, value: output };
}
