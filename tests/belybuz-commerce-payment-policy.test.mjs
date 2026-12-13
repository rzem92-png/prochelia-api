import test from "node:test";
import assert from "node:assert/strict";
import { validateCommercePurchaseIntent } from "../src/belybuz/commerce-payment-policy.js";

const base = {
  purchaseType: "LIVE_GIFT", currency: "EUR", amountCents: 500,
  buyerId: "buyer-1", idempotencyKey: "purchase-idempotency-0001",
  liveSessionId: "live-1", creatorId: "creator-1"
};

test("accepts a structurally valid LIVE gift intent without claiming a charge", () => {
  const result = validateCommercePurchaseIntent(base);
  assert.equal(result.ok, true);
  assert.equal(result.intent.purchaseType, "LIVE_GIFT");
  assert.equal(result.requiresVerifiedPspSettlement, true);
  assert.equal(result.allowsClientToSettle, false);
});

test("supports distinct product and service purchase intents", () => {
  assert.equal(validateCommercePurchaseIntent({
    ...base, purchaseType: "PRODUCT_ORDER", productId: "product-1", sellerId: "seller-1"
  }).ok, true);
  assert.equal(validateCommercePurchaseIntent({
    ...base, purchaseType: "SERVICE_BOOKING", serviceId: "service-1", providerId: "provider-1"
  }).ok, true);
});

test("rejects missing buyer, recipient, product, service or session context", () => {
  assert.ok(validateCommercePurchaseIntent({ ...base, buyerId: "" }).errors.includes("AUTHENTICATED_BUYER_REQUIRED"));
  assert.ok(validateCommercePurchaseIntent({ ...base, creatorId: "" }).errors.includes("GIFT_RECIPIENT_REQUIRED"));
  assert.ok(validateCommercePurchaseIntent({ ...base, liveSessionId: "" }).errors.includes("LIVE_SESSION_REQUIRED"));
  assert.ok(validateCommercePurchaseIntent({ ...base, purchaseType: "PRODUCT_ORDER" }).errors.includes("PRODUCT_REQUIRED"));
  assert.ok(validateCommercePurchaseIntent({ ...base, purchaseType: "SERVICE_BOOKING" }).errors.includes("SERVICE_REQUIRED"));
});

test("rejects invalid amounts, unsupported currencies and weak idempotency keys", () => {
  assert.ok(validateCommercePurchaseIntent({ ...base, amountCents: 0 }).errors.includes("SERVER_PRICE_SNAPSHOT_REQUIRED"));
  assert.ok(validateCommercePurchaseIntent({ ...base, amountCents: 1.5 }).errors.includes("SERVER_PRICE_SNAPSHOT_REQUIRED"));
  assert.ok(validateCommercePurchaseIntent({ ...base, currency: "XYZ" }).errors.includes("CURRENCY_NOT_SUPPORTED"));
  assert.ok(validateCommercePurchaseIntent({ ...base, idempotencyKey: "short" }).errors.includes("IDEMPOTENCY_KEY_INVALID"));
});

test("rejects browser-supplied commission, fees, payout and provider settlement authority", () => {
  for (const field of ["commissionCents", "providerFeeCents", "payoutCents",
    "sellerVerified", "providerVerified", "paymentStatus", "providerPaymentId"]) {
    const result = validateCommercePurchaseIntent({ ...base, [field]: 1 });
    assert.ok(result.errors.includes("CLIENT_FINANCIAL_AUTHORITY_FORBIDDEN"), field);
  }
});

test("rejects unknown purchase types and malformed input", () => {
  assert.equal(validateCommercePurchaseIntent(null).ok, false);
  assert.ok(validateCommercePurchaseIntent({ ...base, purchaseType: "DONATION" }).errors.includes("PURCHASE_TYPE_INVALID"));
});
