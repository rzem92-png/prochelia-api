const STRIPE_API = "https://api.stripe.com/v1";
const STRIPE_V2_API = "https://api.stripe.com/v2";
const STRIPE_V2_VERSION = "2026-12-16.endive";

function stripeKey(env) {
  const key = typeof env?.STRIPE_SECRET_KEY === "string" ? env.STRIPE_SECRET_KEY.trim() : "";
  return key.startsWith("sk_test_") ? key : "";
}

export function stripeSandboxConfigured(env) {
  return Boolean(stripeKey(env) && typeof env?.STRIPE_WEBHOOK_SECRET === "string" && env.STRIPE_WEBHOOK_SECRET.startsWith("whsec_"));
}

export async function stripeRequest(env, path, { method = "POST", params = {}, idempotencyKey } = {}) {
  const key = stripeKey(env);
  if (!key) throw new Error("STRIPE_TEST_SECRET_NOT_CONFIGURED");
  const body = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) body.set(name, String(value));
  }
  const headers = { Authorization: `Bearer ${key}` };
  if (method !== "GET") headers["Content-Type"] = "application/x-www-form-urlencoded";
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  const response = await fetch(`${STRIPE_API}${path}`, {
    method,
    headers,
    ...(method === "GET" ? {} : { body })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error("STRIPE_API_REQUEST_FAILED");
    error.status = response.status;
    error.code = result?.error?.code || "stripe_api_error";
    throw error;
  }
  return result;
}


export async function stripeV2Request(env, path, { method = "POST", payload, idempotencyKey } = {}) {
  const key = stripeKey(env);
  if (!key) throw new Error("STRIPE_TEST_SECRET_NOT_CONFIGURED");
  const headers = {
    Authorization: `Bearer ${key}`,
    "Stripe-Version": STRIPE_V2_VERSION,
    Accept: "application/json"
  };
  if (method !== "GET") headers["Content-Type"] = "application/json";
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  const response = await fetch(`${STRIPE_V2_API}${path}`, {
    method,
    headers,
    ...(method === "GET" ? {} : { body: JSON.stringify(payload ?? {}) })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error("STRIPE_V2_API_REQUEST_FAILED");
    error.status = response.status;
    error.code = result?.error?.code || "stripe_api_error";
    throw error;
  }
  return result;
}

export async function createExpressConnectedAccount(env, { accountToken, userId }) {
  if (!accountToken || !userId) throw new Error("STRIPE_ACCOUNT_TOKEN_REQUIRED");
  return stripeV2Request(env, "/core/accounts", {
    payload: {
      account_token: accountToken,
      dashboard: "express",
      identity: { country: "FR" },
      configuration: {
        recipient: {
          capabilities: {
            stripe_balance: { stripe_transfers: { requested: true } }
          }
        }
      },
      defaults: {
        currency: "eur",
        responsibilities: { fees_collector: "application", losses_collector: "application" }
      },
      include: ["configuration.recipient", "defaults"],
      metadata: { platform: "BELYBUZ", user_id: userId }
    },
    idempotencyKey: `belybuz-connect-v2-account-${userId}`
  });
}

export async function createConnectedAccountLink(env, { accountId, refreshUrl, returnUrl }) {
  if (!/^acct_[A-Za-z0-9]+$/.test(accountId || "") || !isHttpsUrl(refreshUrl) || !isHttpsUrl(returnUrl)) {
    throw new Error("STRIPE_ONBOARDING_URLS_REQUIRED");
  }
  return stripeV2Request(env, "/core/account_links", {
    payload: {
      account: accountId,
      use_case: {
        type: "account_onboarding",
        account_onboarding: {
          refresh_url: refreshUrl,
          return_url: returnUrl,
          collection_options: { fields: "currently_due" }
        }
      }
    },
    idempotencyKey: `belybuz-v2-onboarding-${accountId}-${Date.now()}`
  });
}

export async function getRecipientTransferCapability(env, accountId) {
  if (!/^acct_[A-Za-z0-9]+$/.test(accountId || "")) throw new Error("STRIPE_ACCOUNT_ID_INVALID");
  const account = await stripeV2Request(env, `/core/accounts/${encodeURIComponent(accountId)}?include[]=configuration.recipient`, { method: "GET" });
  const status = account?.configuration?.recipient?.capabilities?.stripe_balance?.stripe_transfers?.status ?? "unknown";
  return { accountId, status, transfersActive: status === "active" };
}

export async function createMissionPaymentIntent(env, {
  amountCents, currency = "eur", transactionId, missionId, clientId, intervenantId, transferGroup
}) {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || !transactionId || !missionId || !transferGroup || !/^[a-z]{3}$/.test(currency)) {
    throw new Error("STRIPE_PAYMENT_INTENT_INPUT_INVALID");
  }
  return stripeRequest(env, "/payment_intents", {
    params: {
      amount: amountCents,
      currency,
      "automatic_payment_methods[enabled]": "true",
      "transfer_group": transferGroup,
      "metadata[platform]": "BELYBUZ",
      "metadata[transaction_id]": transactionId,
      "metadata[mission_id]": missionId,
      "metadata[client_id]": clientId,
      "metadata[intervenant_id]": intervenantId
    },
    idempotencyKey: `belybuz-payment-${transactionId}`
  });
}

export async function createMissionTransfer(env, {
  amountCents, connectedAccountId, sourceChargeId, transactionId, missionId, transferGroup
}) {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || !connectedAccountId || !sourceChargeId || !transactionId || !missionId || !transferGroup) {
    throw new Error("STRIPE_TRANSFER_INPUT_INVALID");
  }
  const capability = await getRecipientTransferCapability(env, connectedAccountId);
  if (!capability.transfersActive) throw new Error("STRIPE_RECIPIENT_TRANSFERS_NOT_ACTIVE");
  return stripeRequest(env, "/transfers", {
    params: {
      amount: amountCents,
      currency: "eur",
      destination: connectedAccountId,
      source_transaction: sourceChargeId,
      transfer_group: transferGroup,
      "metadata[platform]": "BELYBUZ",
      "metadata[transaction_id]": transactionId,
      "metadata[mission_id]": missionId
    },
    idempotencyKey: `belybuz-transfer-${transactionId}`
  });
}

export async function createMissionRefund(env, { paymentIntentId, amountCents, transactionId }) {
  if (!paymentIntentId || !transactionId || (amountCents !== undefined && (!Number.isSafeInteger(amountCents) || amountCents <= 0))) {
    throw new Error("STRIPE_REFUND_INPUT_INVALID");
  }
  return stripeRequest(env, "/refunds", {
    params: {
      payment_intent: paymentIntentId,
      ...(Number.isSafeInteger(amountCents) && amountCents > 0 ? { amount: amountCents } : {}),
      "metadata[platform]": "BELYBUZ",
      "metadata[transaction_id]": transactionId
    },
    idempotencyKey: `belybuz-refund-${transactionId}-${amountCents || "full"}`
  });
}

export function isHttpsUrl(value) {
  try { return new URL(value).protocol === "https:"; }
  catch { return false; }
}

export async function verifyStripeWebhookSignature(rawBody, signatureHeader, secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (typeof rawBody !== "string" || typeof signatureHeader !== "string" || typeof secret !== "string" || !secret.startsWith("whsec_")) return false;
  const parts = signatureHeader.split(",").map(x => x.trim());
  const timestamp = Number(parts.find(x => x.startsWith("t="))?.slice(2));
  const signatures = parts.filter(x => x.startsWith("v1=")).map(x => x.slice(3));
  if (!Number.isInteger(timestamp) || Math.abs(nowSeconds - timestamp) > 300 || !signatures.length) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${rawBody}`)));
  const expected = [...digest].map(x => x.toString(16).padStart(2, "0")).join("");
  return signatures.some(value => {
    if (!/^[a-f0-9]{64}$/i.test(value) || value.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ value.toLowerCase().charCodeAt(i);
    return diff === 0;
  });
}
