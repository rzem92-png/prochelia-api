/**
 * BELYBUZ commerce intent validation.
 *
 * Pure input policy only. This module does not create orders, charge cards,
 * mint gift credits, call a PSP, settle funds, or authorize payouts.
 * All prices, seller ownership, inventory, tax, fees and recipient eligibility
 * must be resolved server-side before a PSP adapter can be invoked.
 */
export const COMMERCE_PURCHASE_TYPES = Object.freeze([
  "LIVE_GIFT",
  "PRODUCT_ORDER",
  "SERVICE_BOOKING"
]);

export const COMMERCE_CURRENCIES = Object.freeze(["EUR", "USD", "DZD"]);

const MAX_AMOUNT_CENTS = 100_000_000;

export function validateCommercePurchaseIntent(input = {}) {
  const errors = [];
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return Object.freeze({ ok: false, errors: Object.freeze(["INVALID_PURCHASE_INTENT"]) });
  }

  const purchaseType = input.purchaseType;
  if (!COMMERCE_PURCHASE_TYPES.includes(purchaseType)) errors.push("PURCHASE_TYPE_INVALID");

  const currency = typeof input.currency === "string" ? input.currency.toUpperCase() : "";
  if (!COMMERCE_CURRENCIES.includes(currency)) errors.push("CURRENCY_NOT_SUPPORTED");

  const amountCents = input.amountCents;
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || amountCents > MAX_AMOUNT_CENTS) {
    errors.push("SERVER_PRICE_SNAPSHOT_REQUIRED");
  }

  if (typeof input.buyerId !== "string" || !input.buyerId.trim()) errors.push("AUTHENTICATED_BUYER_REQUIRED");
  if (typeof input.idempotencyKey !== "string" ||
      input.idempotencyKey.trim().length < 16 ||
      input.idempotencyKey.trim().length > 200) errors.push("IDEMPOTENCY_KEY_INVALID");

  if (purchaseType === "LIVE_GIFT") {
    if (typeof input.liveSessionId !== "string" || !input.liveSessionId.trim()) errors.push("LIVE_SESSION_REQUIRED");
    if (typeof input.creatorId !== "string" || !input.creatorId.trim()) errors.push("GIFT_RECIPIENT_REQUIRED");
  }
  if (purchaseType === "PRODUCT_ORDER") {
    if (typeof input.productId !== "string" || !input.productId.trim()) errors.push("PRODUCT_REQUIRED");
    if (typeof input.sellerId !== "string" || !input.sellerId.trim()) errors.push("SELLER_REQUIRED");
  }
  if (purchaseType === "SERVICE_BOOKING") {
    if (typeof input.serviceId !== "string" || !input.serviceId.trim()) errors.push("SERVICE_REQUIRED");
    if (typeof input.providerId !== "string" || !input.providerId.trim()) errors.push("PROVIDER_REQUIRED");
  }

  // Never accept financial terms or ownership from the browser as authority.
  for (const forbidden of ["commissionCents", "providerFeeCents", "payoutCents",
    "sellerVerified", "providerVerified", "paymentStatus", "providerPaymentId"]) {
    if (Object.hasOwn(input, forbidden)) errors.push("CLIENT_FINANCIAL_AUTHORITY_FORBIDDEN");
  }

  return Object.freeze({
    ok: errors.length === 0,
    errors: Object.freeze([...new Set(errors)]),
    intent: errors.length === 0 ? Object.freeze({
      purchaseType,
      currency,
      amountCents,
      buyerId: input.buyerId.trim(),
      idempotencyKey: input.idempotencyKey.trim()
    }) : null,
    requiresServerPriceSnapshot: true,
    requiresVerifiedPspSettlement: true,
    allowsClientToSettle: false
  });
}
