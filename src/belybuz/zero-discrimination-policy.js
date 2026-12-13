const DECISION_TYPES = Object.freeze([
  "ACCESS", "DISCOVERY", "RANKING", "RECOMMENDATION",
  "MONETIZATION", "PAYOUT", "PRICING", "MODERATION", "SUPPORT"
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
  return Array.isArray(value)
    ? value.filter(item => typeof item === "string").map(item => item.trim().toLowerCase())
    : [];
}

/**
 * Preflight policy guard for product decisions.
 * It does not make the decision or replace authorization, legal review or human moderation.
 */
export function evaluateFairTreatmentDecision(input = {}) {
  const errors = [];
  if (!DECISION_TYPES.includes(input.decisionType)) errors.push("INVALID_DECISION_TYPE");

  const signals = normalizedList(input.featureSignals);
  const forbidden = signals.filter(signal =>
    PROTECTED_SIGNAL_TOKENS.some(token =>
      signal === token || signal.startsWith(token + ":") || signal.startsWith(token + ".")
    )
  );
  if (forbidden.length) errors.push("PROTECTED_TRAIT_SIGNAL_FORBIDDEN");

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

export { DECISION_TYPES, BEHAVIOR_REASON_CODES };
