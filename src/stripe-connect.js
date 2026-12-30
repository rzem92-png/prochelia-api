const STRIPE_API = "https://api.stripe.com";
const STRIPE_V2_VERSION = "2026-09-30.preview";

function requiredString(value, name, max = 255) {
  const result = String(value ?? "").trim();
  if (!result || result.length > max) throw new TypeError(`INVALID_${name.toUpperCase()}`);
  return result;
}

function sandboxKey(env) {
  if (String(env?.PAYMENT_ENV || "").toLowerCase() !== "sandbox" ||
      String(env?.STRIPE_CONNECT_SANDBOX_ENABLED || "").toLowerCase() !== "true") {
    throw new Error("STRIPE_SANDBOX_DISABLED");
  }
  const key = requiredString(env?.STRIPE_SECRET_KEY, "stripe_secret_key", 512);
  if (!/^(sk|rk)_test_[A-Za-z0-9_]+$/.test(key)) throw new Error("STRIPE_TEST_KEY_REQUIRED");
  return key;
}

export function stripeSandboxConfigured(env) {
  try { sandboxKey(env); return true; } catch { return false; }
}

function encodeForm(values) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== null) params.set(key, String(value));
  }
  return params;
}

async function stripeRequest(env, path, { method = "GET", body, idempotencyKey, apiVersion, fetchImpl = fetch } = {}) {
  const key = sandboxKey(env);
  if (!/^\/(v1|v2)\/[A-Za-z0-9_./-]+$/.test(path) || path.includes("..")) {
    throw new TypeError("INVALID_STRIPE_PATH");
  }
  const headers = {
    Authorization: `Bearer ${key}`,
    Accept: "application/json"
  };
  if (apiVersion) headers["Stripe-Version"] = apiVersion;
  if (idempotencyKey) headers["Idempotency-Key"] = requiredString(idempotencyKey, "idempotency_key", 200);
  let payload;
  if (body !== undefined) {
    if (body instanceof URLSearchParams) {
      headers["Content-Type"] = "application/x-www-form-urlencoded";
      payload = body.toString();
    } else {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(body);
    }
  }
  const response = await fetchImpl(`${STRIPE_API}${path}`, {
    method, headers, body: payload
  });
  let result;
  try { result = await response.json(); } catch { throw new Error("STRIPE_INVALID_RESPONSE"); }
  if (!response.ok) {
    const error = new Error("STRIPE_API_REQUEST_FAILED");
    error.status = response.status;
    error.code = result?.error?.code || "stripe_api_error";
    throw error;
  }
  return result;
}

export async function createStripeRecipientAccount(env, input, options = {}) {
  const contactEmail = requiredString(input?.contactEmail, "contact_email", 320);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) throw new TypeError("INVALID_CONTACT_EMAIL");
  const country = requiredString(input?.country, "country", 2).toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) throw new TypeError("INVALID_COUNTRY");
  const displayName = requiredString(input?.displayName, "display_name", 200);
  const idempotencyKey = requiredString(options.idempotencyKey, "idempotency_key", 200);
  return stripeRequest(env, "/v2/core/accounts", {
    method: "POST",
    apiVersion: STRIPE_V2_VERSION,
    idempotencyKey,
    body: {
      contact_email: contactEmail,
      display_name: displayName,
      identity: { country, entity_type: input.entityType === "company" ? "company" : "individual" },
      dashboard: "express",
      defaults: { responsibilities: { fees_collector: "application", losses_collector: "application" } },
      configuration: {
        recipient: {
          capabilities: {
            stripe_balance: { stripe_transfers: { requested: true } }
          }
        }
      },
      include: ["configuration.recipient", "requirements", "identity"]
    },
    fetchImpl: options.fetchImpl
  });
}

export async function createStripeOnboardingLink(env, input, options = {}) {
  const account = requiredString(input?.accountId, "account_id", 255);
  const refreshUrl = new URL(requiredString(input?.refreshUrl, "refresh_url", 2048));
  const returnUrl = new URL(requiredString(input?.returnUrl, "return_url", 2048));
  // Stripe-hosted onboarding links must only redirect to authenticated HTTPS
  // origins. Reject plaintext HTTP and embedded credentials before any API call.
  if ([refreshUrl, returnUrl].some(url =>
    url.protocol !== "https:" || url.username || url.password
  )) {
    throw new TypeError("INVALID_ONBOARDING_URL");
  }
  const idempotencyKey = requiredString(options.idempotencyKey, "idempotency_key", 200);
  return stripeRequest(env, "/v2/core/account_links", {
    method: "POST",
    apiVersion: STRIPE_V2_VERSION,
    idempotencyKey,
    body: {
      account,
      use_case: {
        type: "account_onboarding",
        account_onboarding: {
          refresh_url: refreshUrl.toString(),
          return_url: returnUrl.toString(),
          collection_options: { fields: "eventually_due" }
        }
      }
    },
    fetchImpl: options.fetchImpl
  });
}

export async function createStripeMissionPaymentIntent(env, input, options = {}) {
  const amount = Number(input?.amountCents);
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new TypeError("INVALID_PAYMENT_AMOUNT");
  const missionId = requiredString(input?.missionId, "mission_id", 200);
  const transactionId = requiredString(input?.transactionId, "transaction_id", 200);
  const idempotencyKey = requiredString(options.idempotencyKey, "idempotency_key", 200);
  const body = encodeForm({
    amount,
    currency: "eur",
    "automatic_payment_methods[enabled]": "true",
    "transfer_group": `mission_${missionId}`,
    "metadata[mission_id]": missionId,
    "metadata[transaction_id]": transactionId,
    "metadata[flow]": "prochelia_marketplace_sandbox"
  });
  return stripeRequest(env, "/v1/payment_intents", {
    method: "POST", body, idempotencyKey, fetchImpl: options.fetchImpl
  });
}

export async function createStripeMissionTransfer(env, input, options = {}) {
  const amount = Number(input?.amountCents);
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new TypeError("INVALID_TRANSFER_AMOUNT");
  const destination = requiredString(input?.destinationAccountId, "destination_account_id", 255);
  const missionId = requiredString(input?.missionId, "mission_id", 200);
  const transactionId = requiredString(input?.transactionId, "transaction_id", 200);
  const sourceTransaction = input?.sourceTransactionId
    ? requiredString(input.sourceTransactionId, "source_transaction_id", 255) : undefined;
  const idempotencyKey = requiredString(options.idempotencyKey, "idempotency_key", 200);
  const body = encodeForm({
    amount,
    currency: "eur",
    destination,
    source_transaction: sourceTransaction,
    transfer_group: `mission_${missionId}`,
    "metadata[mission_id]": missionId,
    "metadata[transaction_id]": transactionId,
    "metadata[flow]": "prochelia_marketplace_sandbox"
  });
  return stripeRequest(env, "/v1/transfers", {
    method: "POST", body, idempotencyKey, fetchImpl: options.fetchImpl
  });
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyStripeWebhookSignature(rawBody, signatureHeader, secret, {
  nowSeconds = Math.floor(Date.now() / 1000), toleranceSeconds = 300, cryptoImpl = crypto
} = {}) {
  if (typeof rawBody !== "string" || typeof signatureHeader !== "string" || typeof secret !== "string" || !secret) return false;
  const parts = signatureHeader.split(",").map(part => part.trim());
  const timestampPart = parts.find(part => part.startsWith("t="));
  const signatures = parts.filter(part => part.startsWith("v1=")).map(part => part.slice(3));
  if (!timestampPart || !signatures.length) return false;
  const timestamp = Number(timestampPart.slice(2));
  if (!Number.isSafeInteger(timestamp) || Math.abs(nowSeconds - timestamp) > toleranceSeconds) return false;
  const key = await cryptoImpl.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const digest = new Uint8Array(await cryptoImpl.subtle.sign(
    "HMAC", key, new TextEncoder().encode(`${timestamp}.${rawBody}`)
  ));
  let expected = "";
  for (const byte of digest) expected += byte.toString(16).padStart(2, "0");
  // Stripe v1 signatures use the hexadecimal HMAC-SHA256 digest.
  return signatures.some(signature => /^[a-f0-9]{64}$/i.test(signature) &&
    constantTimeEqual(signature.toLowerCase(), expected));
}
