import test from "node:test";
import assert from "node:assert/strict";
import { evaluateCreatorOfferTransparency } from "../src/belybuz/orbit/creator-offer-transparency.js";

const creatorOfferFixture = () => ({
  offer: {
    offerId: "offer-1", grossMinor: 10000, platformFeeMinor: 500, creatorCostMinor: 2000,
    currency: "EUR", durationMinutes: 30, deadlineMs: 2000000, postedAtMs: 900000,
    requiredSkills: ["text_editing", "design"], deliverableCount: 2,
    paymentTerms: "Payment within 14 days after approved delivery",
    riskDisclosure: "Estimated value excludes taxes and actual time may vary",
    earningsGuaranteed: false, manipulativeUrgency: false
  },
  policy: {
    allowedCurrencies: ["EUR", "USD"], maxFeeBps: 1000, minNetMinor: 1000,
    maxDurationMinutes: 180, maxDeliverables: 5, maxSkillCount: 5, maxAgeMs: 2592000000
  },
  nowMs: 1000000
});

test("offer transparency computes net, fee and hourly estimate without promises", () => {
  const result = evaluateCreatorOfferTransparency(creatorOfferFixture());
  assert.equal(result.outcome, "discovery_eligible");
  assert.equal(result.transparentValue.netMinor, 7500);
  assert.equal(result.transparentValue.feeBpsCeiling, 500);
  assert.equal(result.transparentValue.estimatedNetHourlyMinor, 15000);
  assert.equal(result.estimatedOnly, true);
  assert.equal(result.earningsGuaranteed, false);
});

test("offer blocks excessive fee, nonpositive and below-minimum net", () => {
  const fee = creatorOfferFixture(); fee.offer.platformFeeMinor = 2000;
  assert.ok(evaluateCreatorOfferTransparency(fee).codes.includes("FEE_CAP_EXCEEDED"));
  const zero = creatorOfferFixture(); zero.offer.creatorCostMinor = 9500;
  assert.ok(evaluateCreatorOfferTransparency(zero).codes.includes("NET_VALUE_NONPOSITIVE"));
  const low = creatorOfferFixture(); low.offer.creatorCostMinor = 9000;
  assert.ok(evaluateCreatorOfferTransparency(low).codes.includes("NET_VALUE_TOO_LOW"));
});

test("offer blocks duration, deliverable and posting-age limits", () => {
  const duration = creatorOfferFixture(); duration.offer.durationMinutes = 181;
  assert.ok(evaluateCreatorOfferTransparency(duration).codes.includes("DURATION_CAP_EXCEEDED"));
  const deliverables = creatorOfferFixture(); deliverables.offer.deliverableCount = 6;
  assert.ok(evaluateCreatorOfferTransparency(deliverables).codes.includes("DELIVERABLE_CAP_EXCEEDED"));
  const expired = creatorOfferFixture(); expired.offer.deadlineMs = 1000000;
  assert.ok(evaluateCreatorOfferTransparency(expired).codes.includes("OFFER_EXPIRED"));
  const stale = creatorOfferFixture(); stale.offer.postedAtMs = 0; stale.policy.maxAgeMs = 500000;
  assert.ok(evaluateCreatorOfferTransparency(stale).codes.includes("OFFER_STALE"));
});

test("offer forbids guaranteed earnings and manipulative urgency", () => {
  const guarantee = creatorOfferFixture(); guarantee.offer.earningsGuaranteed = true;
  assert.ok(evaluateCreatorOfferTransparency(guarantee).codes.includes("EARNINGS_PROMISE_FORBIDDEN"));
  const urgency = creatorOfferFixture(); urgency.offer.manipulativeUrgency = true;
  assert.ok(evaluateCreatorOfferTransparency(urgency).codes.includes("MANIPULATIVE_URGENCY_FORBIDDEN"));
});

test("offer requires explicit payment terms and risk disclosure", () => {
  const terms = creatorOfferFixture(); terms.offer.paymentTerms = "";
  assert.ok(evaluateCreatorOfferTransparency(terms).codes.includes("PAYMENT_TERMS_REQUIRED"));
  const risk = creatorOfferFixture(); risk.offer.riskDisclosure = "";
  assert.ok(evaluateCreatorOfferTransparency(risk).codes.includes("RISK_DISCLOSURE_REQUIRED"));
});

test("offer blocks disallowed currency and future posted time", () => {
  const currency = creatorOfferFixture(); currency.offer.currency = "CAD";
  assert.deepEqual(evaluateCreatorOfferTransparency(currency), { outcome: "blocked", codes: ["CURRENCY_NOT_ALLOWED"] });
  const future = creatorOfferFixture(); future.offer.postedAtMs = 1000001;
  assert.equal(evaluateCreatorOfferTransparency(future).code, "POSTED_TIME_IN_FUTURE");
});

test("offer rejects malformed skills, policy and unknown fields", () => {
  const skills = creatorOfferFixture(); skills.offer.requiredSkills = ["bad skill"];
  assert.equal(evaluateCreatorOfferTransparency(skills).code, "SKILLS_INVALID");
  const policy = creatorOfferFixture(); policy.policy.maxFeeBps = 10001;
  assert.equal(evaluateCreatorOfferTransparency(policy).code, "POLICY_INVALID");
  const extra = creatorOfferFixture(); extra.offer.extra = 1;
  assert.equal(evaluateCreatorOfferTransparency(extra).outcome, "invalid");
  const duplicateSkills = creatorOfferFixture(); duplicateSkills.offer.requiredSkills = ["design", "design"];
  assert.equal(evaluateCreatorOfferTransparency(duplicateSkills).code, "SKILLS_INVALID");
  const unsafeCurrencies = creatorOfferFixture(); unsafeCurrencies.policy.allowedCurrencies = ["EUR", 4];
  assert.equal(evaluateCreatorOfferTransparency(unsafeCurrencies).outcome, "invalid");
  const duplicateCurrencies = creatorOfferFixture(); duplicateCurrencies.policy.allowedCurrencies = ["EUR", "EUR"];
  assert.equal(evaluateCreatorOfferTransparency(duplicateCurrencies).code, "POLICY_INVALID");
});

test("offer rejects hourly overflow and rounds fee basis points upward", () => {
  const overflow = creatorOfferFixture();
  overflow.offer.grossMinor = Number.MAX_SAFE_INTEGER;
  overflow.offer.platformFeeMinor = 0;
  overflow.offer.creatorCostMinor = 0;
  overflow.offer.durationMinutes = 1;
  assert.equal(evaluateCreatorOfferTransparency(overflow).code, "HOURLY_VALUE_OVERFLOW");
  const rounding = creatorOfferFixture();
  rounding.offer.grossMinor = 3;
  rounding.offer.platformFeeMinor = 1;
  rounding.offer.creatorCostMinor = 0;
  rounding.offer.durationMinutes = 60;
  rounding.policy.maxFeeBps = 10000;
  rounding.policy.minNetMinor = 0;
  assert.equal(evaluateCreatorOfferTransparency(rounding).transparentValue.feeBpsCeiling, 3334);
});

test("offer guard fails closed on accessor and proxy input", () => {
  const accessor = creatorOfferFixture();
  Object.defineProperty(accessor.offer, "grossMinor", { enumerable: true, get() { throw new Error("blocked"); } });
  assert.equal(evaluateCreatorOfferTransparency(accessor).outcome, "invalid");
  const proxy = new Proxy(creatorOfferFixture(), { ownKeys() { throw new Error("hostile"); } });
  assert.deepEqual(evaluateCreatorOfferTransparency(proxy), { outcome: "invalid", code: "INPUT_SHAPE" });
});

test("offer fee cap exact boundary passes and one minor unit over fails", () => {
  const input = creatorOfferFixture();
  input.policy.maxFeeBps = 500;
  assert.equal(evaluateCreatorOfferTransparency(input).outcome, "discovery_eligible");
  input.offer.platformFeeMinor = 501;
  assert.ok(evaluateCreatorOfferTransparency(input).codes.includes("FEE_CAP_EXCEEDED"));
});
