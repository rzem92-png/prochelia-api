import test from "node:test";
import assert from "node:assert/strict";
import { creatorAcceptancePreflight } from "../src/belybuz/orbit/creator-acceptance-preflight.js";

const acceptanceBase = () => ({
  offer: {
    offerId: "offer-1", creatorId: "creator-1", tenantId: "tenant-1", status: "published",
    version: 4, currency: "EUR", grossMinor: 10000, feeBps: 1000, netMinor: 9000,
    termsFingerprint: "b".repeat(64), expiresAtMs: 5000
  },
  scope: { tenantId: "tenant-1", requesterId: "requester-1" },
  actor: { role: "requester", actorId: "requester-1", tenantId: "tenant-1", userId: "requester-1" },
  consent: { terms: true, netDisclosure: true, riskDisclosure: true, noGuaranteeAcknowledged: true },
  termsFingerprint: "b".repeat(64),
  expectedOfferVersion: 4,
  requestKey: "accept-req-1",
  nowMs: 1000
});

test("acceptance preflight creates immutable disclosure snapshot but no contract or payment", () => {
  const result = creatorAcceptancePreflight(acceptanceBase());
  assert.equal(result.outcome, "eligible_for_separate_acceptance");
  assert.deepEqual(result.acceptedSnapshot, { currency: "EUR", grossMinor: 10000, feeMinor: 1000, netMinor: 9000, feeBps: 1000 });
  assert.equal(Object.isFrozen(result.acceptedSnapshot), true);
  assert.equal(result.executionAllowed, false);
  assert.equal(result.contractFinalized, false);
  assert.equal(result.paymentAuthorized, false);
});

test("acceptance requires exact requester actor, tenant and offer scope", () => {
  const wrongUser = acceptanceBase(); wrongUser.actor.userId = "other";
  assert.equal(creatorAcceptancePreflight(wrongUser).code, "SCOPE_OR_ACTOR_DENIED");
  const wrongActor = acceptanceBase(); wrongActor.actor.actorId = "other";
  assert.equal(creatorAcceptancePreflight(wrongActor).code, "SCOPE_OR_ACTOR_DENIED");
});

test("acceptance rejects unpublished, stale-version and expired offers", () => {
  const unpublished = acceptanceBase(); unpublished.offer.status = "draft";
  assert.equal(creatorAcceptancePreflight(unpublished).code, "OFFER_NOT_PUBLISHED");
  const stale = acceptanceBase(); stale.expectedOfferVersion = 3;
  assert.equal(creatorAcceptancePreflight(stale).code, "OFFER_VERSION_CONFLICT");
  const expired = acceptanceBase(); expired.nowMs = 5000;
  assert.equal(creatorAcceptancePreflight(expired).code, "OFFER_EXPIRED");
});

test("acceptance rejects changed terms and incomplete consent", () => {
  const changed = acceptanceBase(); changed.termsFingerprint = "c".repeat(64);
  assert.equal(creatorAcceptancePreflight(changed).code, "TERMS_CHANGED");
  const consent = acceptanceBase(); consent.consent.riskDisclosure = false;
  assert.equal(creatorAcceptancePreflight(consent).code, "CONSENT_INCOMPLETE");
});

test("acceptance blocks zero net, invalid fee, malformed currency and arithmetic overflow", () => {
  const zero = acceptanceBase(); zero.offer.netMinor = 0;
  assert.equal(creatorAcceptancePreflight(zero).code, "NONPOSITIVE_VALUE");
  const fee = acceptanceBase(); fee.offer.feeBps = 10001;
  assert.equal(creatorAcceptancePreflight(fee).code, "NUMERIC_INVALID");
  const currency = acceptanceBase(); currency.offer.currency = "EURO";
  assert.equal(creatorAcceptancePreflight(currency).code, "TERMS_INVALID");
  const overflow = acceptanceBase(); overflow.offer.grossMinor = Number.MAX_SAFE_INTEGER;
  overflow.offer.netMinor = 1; overflow.offer.feeBps = 10000;
  assert.equal(creatorAcceptancePreflight(overflow).code, "NUMERIC_INVALID");
});

test("acceptance fails closed on unknown fields and accessors", () => {
  const extra = acceptanceBase(); extra.offer.extra = "bad";
  assert.equal(creatorAcceptancePreflight(extra).code, "SHAPE_INVALID");
  const accessor = acceptanceBase();
  Object.defineProperty(accessor.actor, "userId", { enumerable: true, get() { throw new Error("hostile"); } });
  assert.equal(creatorAcceptancePreflight(accessor).outcome, "blocked");
});

test("acceptance rejects fee-basis-point disclosure inconsistent with gross and net", () => {
  const input = acceptanceBase(); input.offer.feeBps = 999;
  assert.equal(creatorAcceptancePreflight(input).code, "FEE_DISCLOSURE_MISMATCH");
});

test("creator cannot accept their own offer", () => {
  const input = acceptanceBase();
  input.scope.requesterId = "creator-1";
  input.actor.actorId = "creator-1";
  input.actor.userId = "creator-1";
  assert.equal(creatorAcceptancePreflight(input).code, "SELF_ACCEPTANCE_FORBIDDEN");
});

test("acceptance validators do not dispatch through mutable RegExp and Array prototype hooks", () => {
  const originalTest = RegExp.prototype.test;
  const originalSome = Array.prototype.some;
  const originalIncludes = Array.prototype.includes;
  const originalIterator = Array.prototype[Symbol.iterator];
  let valid;
  let malformedFingerprint;
  let malformedCurrency;
  try {
    RegExp.prototype.test = () => { throw new Error("untrusted RegExp hook"); };
    Array.prototype.some = () => { throw new Error("untrusted Array.some hook"); };
    Array.prototype.includes = () => { throw new Error("untrusted Array.includes hook"); };
    Array.prototype[Symbol.iterator] = () => { throw new Error("untrusted Array iterator hook"); };
    valid = creatorAcceptancePreflight(acceptanceBase());
    const fingerprint = acceptanceBase();
    fingerprint.offer.termsFingerprint = "x".repeat(64);
    fingerprint.termsFingerprint = "x".repeat(64);
    malformedFingerprint = creatorAcceptancePreflight(fingerprint);
    const currency = acceptanceBase();
    currency.offer.currency = "eur";
    malformedCurrency = creatorAcceptancePreflight(currency);
  } finally {
    RegExp.prototype.test = originalTest;
    Array.prototype.some = originalSome;
    Array.prototype.includes = originalIncludes;
    Array.prototype[Symbol.iterator] = originalIterator;
  }
  assert.equal(valid.outcome, "eligible_for_separate_acceptance");
  assert.equal(malformedFingerprint.code, "TERMS_INVALID");
  assert.equal(malformedCurrency.code, "TERMS_INVALID");
});
