const DECISION_TYPES = Object.freeze([
  "ACCESS", "DISCOVERY", "RANKING", "RECOMMENDATION",
  "MONETIZATION", "PAYOUT", "PRICING", "MODERATION", "SUPPORT"
]);

// Fail-closed allowlist: new model or product signals require explicit review.
const ALLOWED_NEUTRAL_SIGNALS = new Set([
  "content_quality",
  "viewer_choice",
  "safety_status",
  "account_security_status",
  "verified_fraud_evidence",
  "technical_availability"
]);

const PROTECTED_SIGNAL_TOKENS = Object.freeze([
  "sex", "sexual_orientation", "gender_identity", "gender_expression",
  "sex_characteristics", "intersex", "race", "ethnicity", "nationality",
  "disability", "health", "religion", "belief", "political_opinion",
  "philosophical_opinion", "age", "social_status", "economic_status",
  "language", "pronouns"
]);

const BEHAVIOR_REASON_CODES = Object.freeze([
  "COMMUNITY_RULE_VIOLATION", "VERIFIED_FRAUD_RISK",
  "ACCOUNT_SECURITY_RISK", "LEGAL_REQUIREMENT",
  "TECHNICAL_ELIGIBILITY", "USER_REQUEST"
]);

const HIGH_IMPACT_ACTIONS = new Set([
  "ACCOUNT_RESTRICTION", "VISIBILITY_PENALTY", "MONETIZATION_HOLD",
  "PAYOUT_HOLD", "SUSPENSION", "PERMANENT_BAN"
]);

function normalizedList(value) {
  if (!Array.isArray(value) || value.some(item => typeof item !== "string")) return null;
  return value.map(item => item.trim().toLowerCase()).filter(Boolean);
}

/**
 * Preflight policy guard for product decisions.
 * It does not make the decision or replace authorization, legal review or human moderation.
 * Unknown signals fail closed pending documented fairness/privacy review.
 */
export function evaluateFairTreatmentDecision(input = {}) {
  const errors = [];
  if (!DECISION_TYPES.includes(input.decisionType)) errors.push("INVALID_DECISION_TYPE");

  const signals = normalizedList(input.featureSignals);
  if (signals === null) {
    errors.push("INVALID_FEATURE_SIGNALS");
  } else {
    const forbidden = signals.filter(signal =>
      PROTECTED_SIGNAL_TOKENS.some(token =>
        signal === token || signal.includes(token + ":") ||
        signal.includes(token + ".") || signal.includes(token + "_")
      )
    );
    if (forbidden.length) errors.push("PROTECTED_TRAIT_SIGNAL_FORBIDDEN");

    if (signals.some(signal => !ALLOWED_NEUTRAL_SIGNALS.has(signal))) {
      errors.push("UNREVIEWED_FEATURE_SIGNAL_FORBIDDEN");
    }
  }

  const reason = typeof input.reasonCode === "string" ? input.reasonCode : "";
  if (!BEHAVIOR_REASON_CODES.includes(reason)) errors.push("NON_BEHAVIORAL_REASON_REQUIRED");

  const highImpact = HIGH_IMPACT_ACTIONS.has(input.action);
  if (highImpact && input.humanReview !== true) errors.push("HUMAN_REVIEW_REQUIRED");
  if (input.appealAvailable !== true) errors.push("ACCESSIBLE_APPEAL_REQUIRED");

  if (input.accommodationRequested === true && input.accommodationConsidered !== true) {
    errors.push("ACCESSIBILITY_ACCOMMODATION_REVIEW_REQUIRED");
  }

  return Object.freeze({
    allowedByPolicy: errors.length === 0,
    errors: Object.freeze(errors),
    requiresHumanReview: highImpact,
    protectedTraitValuesReturned: false
  });
}

export { DECISION_TYPES, BEHAVIOR_REASON_CODES, ALLOWED_NEUTRAL_SIGNALS };
