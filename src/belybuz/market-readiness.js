const REQUIRED_MARKET_GATES = Object.freeze([
  "legalReview",
  "pspEligibility",
  "providerVerification",
  "paymentEndToEnd",
  "payoutEndToEnd",
  "refundsAndDisputes",
  "taxAndInvoicing",
  "privacyAndDataCompliance",
  "tenantIsolation",
  "monitoringAndKillSwitch"
]);

const MARKET_STATES = new Set([
  "PREPARATION",
  "TEST",
  "ACTIVE",
  "SUSPENDED",
  "RETIRED"
]);

/**
 * Evaluate a market configuration without performing side effects.
 * Missing, malformed, stale, or contradictory evidence always fails closed.
 */
export function evaluateMarketReadiness(market, now = new Date()) {
  const state = MARKET_STATES.has(market?.status) ? market.status : "PREPARATION";
  const countryCode = typeof market?.countryCode === "string" ? market.countryCode : "";
  const validCountryCode = /^[A-Z]{2}$/.test(countryCode);
  const gates = market?.gates && typeof market.gates === "object" ? market.gates : {};
  const missingGates = REQUIRED_MARKET_GATES.filter((gate) => gates[gate] !== true);
  const approvedBy = typeof market?.approval?.approvedBy === "string"
    ? market.approval.approvedBy.trim()
    : "";
  const approvedAt = market?.approval?.approvedAt;
  const reviewDueAt = market?.approval?.reviewDueAt;
  const approvedTime = typeof approvedAt === "string" ? Date.parse(approvedAt) : NaN;
  const reviewTime = typeof reviewDueAt === "string" ? Date.parse(reviewDueAt) : NaN;
  const nowTime = now instanceof Date ? now.getTime() : NaN;
  const approvalValid = Boolean(
    approvedBy &&
    Number.isFinite(approvedTime) &&
    Number.isFinite(reviewTime) &&
    Number.isFinite(nowTime) &&
    approvedTime <= nowTime &&
    reviewTime > nowTime
  );

  const eligible = validCountryCode &&
    state === "ACTIVE" &&
    missingGates.length === 0 &&
    approvalValid;
  const transactionsEnabled = eligible &&
    market?.capabilities?.paymentAcceptance === true &&
    market?.capabilities?.providerPayout === true;

  return Object.freeze({
    countryCode: validCountryCode ? countryCode : null,
    status: state,
    publicAccess: market?.capabilities?.publicAccess === true && state !== "RETIRED",
    paidTransactionsEnabled: transactionsEnabled,
    providerRegistrationEnabled: market?.capabilities?.providerRegistration === true &&
      (state === "PREPARATION" || state === "TEST" || state === "ACTIVE"),
    paymentAcceptanceEnabled: transactionsEnabled,
    providerPayoutEnabled: transactionsEnabled,
    missingGates: Object.freeze(missingGates),
    approvalValid
  });
}

export { REQUIRED_MARKET_GATES, MARKET_STATES };
