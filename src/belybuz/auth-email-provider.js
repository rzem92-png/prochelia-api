const BREVO_TRANSACTIONAL_ENDPOINT = "https://api.brevo.com/v3/smtp/email";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function configured(env) {
  return env?.AUTH_EMAIL_PROVIDER === "brevo" &&
    typeof env.BREVO_API_KEY === "string" && env.BREVO_API_KEY.trim().length >= 20 &&
    typeof env.AUTH_EMAIL_FROM_EMAIL === "string" &&
    EMAIL_RE.test(env.AUTH_EMAIL_FROM_EMAIL.trim()) &&
    typeof env.AUTH_EMAIL_FROM_NAME === "string" &&
    env.AUTH_EMAIL_FROM_NAME.trim().length > 0;
}

/**
 * Send a transactional authentication email through Brevo.
 *
 * This adapter deliberately does not create challenges, tokens, links, or
 * authentication state. Callers must generate and persist those securely
 * before invoking it. No provider response body or secret is returned.
 */
export async function sendAuthEmail(env, {
  to,
  subject,
  text,
  html,
  kind
} = {}) {
  if (!configured(env)) {
    return { ok: false, code: "AUTH_EMAIL_PROVIDER_NOT_CONFIGURED", retryable: false };
  }

  const recipient = typeof to === "string" ? to.trim().toLowerCase() : "";
  if (!EMAIL_RE.test(recipient) ||
      typeof subject !== "string" || !subject.trim() || subject.length > 180 ||
      typeof text !== "string" || !text.trim() ||
      typeof html !== "string" || !html.trim() ||
      typeof kind !== "string" || !/^[A-Z_]{3,40}$/.test(kind)) {
    return { ok: false, code: "AUTH_EMAIL_INVALID_MESSAGE", retryable: false };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(BREVO_TRANSACTIONAL_ENDPOINT, {
      method: "POST",
      headers: {
        "accept": "application/json",
        "content-type": "application/json",
        "api-key": env.BREVO_API_KEY
      },
      body: JSON.stringify({
        sender: {
          name: env.AUTH_EMAIL_FROM_NAME.trim().slice(0, 70),
          email: env.AUTH_EMAIL_FROM_EMAIL.trim().toLowerCase()
        },
        to: [{ email: recipient }],
        subject: subject.trim(),
        textContent: text,
        htmlContent: html,
        tags: ["belybuz-auth", kind.toLowerCase()]
      }),
      signal: controller.signal,
      redirect: "error"
    });

    if (!response.ok) {
      return {
        ok: false,
        code: response.status === 429 ? "AUTH_EMAIL_PROVIDER_RATE_LIMITED" : "AUTH_EMAIL_PROVIDER_REJECTED",
        retryable: response.status === 429 || response.status >= 500
      };
    }

    let providerMessageId = null;
    try {
      const payload = await response.json();
      if (typeof payload?.messageId === "string") providerMessageId = payload.messageId;
    } catch {
      // A successful provider status is sufficient; do not leak response content.
    }
    return { ok: true, code: "AUTH_EMAIL_ACCEPTED", providerMessageId };
  } catch (error) {
    return {
      ok: false,
      code: error?.name === "AbortError" ? "AUTH_EMAIL_PROVIDER_TIMEOUT" : "AUTH_EMAIL_PROVIDER_UNAVAILABLE",
      retryable: true
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function authEmailProviderReady(env) {
  return configured(env);
}
