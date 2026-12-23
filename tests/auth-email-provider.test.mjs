import test from "node:test";
import assert from "node:assert/strict";
import { authEmailProviderReady, sendAuthEmail } from "../src/belybuz/auth-email-provider.js";

const env = {
  AUTH_EMAIL_PROVIDER: "brevo",
  BREVO_API_KEY: "x".repeat(32),
  AUTH_EMAIL_FROM_EMAIL: "no-reply@example.test",
  AUTH_EMAIL_FROM_NAME: "BELYBUZ"
};
const message = {
  to: "person@example.test",
  subject: "Code de vérification BELYBUZ",
  text: "Votre code est 123456.",
  html: "<p>Votre code est <strong>123456</strong>.</p>",
  kind: "LOGIN_MFA"
};

test("provider readiness fails closed until every setting is present", () => {
  assert.equal(authEmailProviderReady({}), false);
  assert.equal(authEmailProviderReady({ ...env, BREVO_API_KEY: "" }), false);
  assert.equal(authEmailProviderReady(env), true);
});

test("invalid messages are rejected before network access", async () => {
  const result = await sendAuthEmail(env, { ...message, to: "not-an-email" });
  assert.deepEqual(result, { ok: false, code: "AUTH_EMAIL_INVALID_MESSAGE", retryable: false });
});

test("provider acceptance returns only a sanitized message identifier", async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = { url, options };
    return new Response(JSON.stringify({ messageId: "provider-id-123" }), { status: 201 });
  };
  const result = await sendAuthEmail(env, message);
  assert.equal(result.ok, true);
  assert.equal(result.providerMessageId, "provider-id-123");
  assert.equal(captured.url, "https://api.brevo.com/v3/smtp/email");
  assert.equal(captured.options.headers["api-key"], env.BREVO_API_KEY);
  const payload = JSON.parse(captured.options.body);
  assert.deepEqual(payload.to, [{ email: "person@example.test" }]);
  assert.deepEqual(payload.tags, ["belybuz-auth", "login_mfa"]);
  assert.equal(payload.sender.email, "no-reply@example.test");
});

test("provider rejection is sanitized and rate limits are retryable", async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response("private provider details", { status: 429 });
  assert.deepEqual(await sendAuthEmail(env, message), {
    ok: false, code: "AUTH_EMAIL_PROVIDER_RATE_LIMITED", retryable: true
  });
});

test("network failure never exposes provider credentials or payload", async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => { throw new Error("secret-bearing network error"); };
  const result = await sendAuthEmail(env, message);
  assert.equal(result.ok, false);
  assert.equal(result.code, "AUTH_EMAIL_PROVIDER_UNAVAILABLE");
  assert.equal(JSON.stringify(result).includes(env.BREVO_API_KEY), false);
});
