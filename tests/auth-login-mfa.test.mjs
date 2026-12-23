import test from "node:test";
import assert from "node:assert/strict";
import { handleAuthLifecycleRoute, validEmail, validEmailCode, b64url } from "../src/belybuz/auth-lifecycle.js";
import { base64url as webauthnBase64url } from "../src/belybuz/auth-webauthn.js";
import { readFile } from "node:fs/promises";

test("login email verification route fails closed without D1", async () => {
  const response = await handleAuthLifecycleRoute(new Request("https://example.test/api/auth/login/verify", {
    method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({email:"person@example.test",code:"12345678"})
  }), {});
  assert.equal(response.status,503);
});

test("email MFA challenge purposes are included in transactional templates", async () => {
  const source = await readFile(new URL("../src/belybuz/auth-lifecycle.js", import.meta.url), "utf8");
  assert.match(source, /LOGIN_MFA: "Votre code de connexion BELYBUZ"/);
  assert.match(source, /EMAIL_VERIFICATION: "Vérification de votre adresse e-mail BELYBUZ"/);
  assert.match(source, /startLoginEmailChallenge/);
  assert.match(source, /PASSWORD_RESET/);
});

test("password login requires a one-time email challenge before session creation", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const login = source.slice(source.indexOf("async function login("), source.indexOf("async function logout("));
  assert.match(login, /startLoginEmailChallenge/);
  assert.match(login, /disabled_at/);
  assert.match(login, /must_reset_password/);
  assert.match(login, /mfa_required:true/);
  assert.doesNotMatch(login, /createSession\(env, user\.id\)/);
});

test("successful email MFA response preserves the secure session cookie header", async () => {
  const source = await readFile(new URL("../src/belybuz/auth-lifecycle.js", import.meta.url), "utf8");
  const helper = source.slice(source.indexOf("function json("), source.indexOf("function clean("));
  assert.match(helper, /extraHeaders\s*=\s*\{\}/);
  assert.match(helper, /\.\.\.extraHeaders/);
  assert.match(source, /"set-cookie":\s*`prochelia_session=/);
  assert.match(source, /HttpOnly; Secure; SameSite=Lax/);
});


test("email validation accepts normal addresses and rejects malformed values", () => {
  assert.equal(validEmail("person@example.test"), true);
  assert.equal(validEmail("first.last+tag@example.co.uk"), true);
  assert.equal(validEmail("not-an-email"), false);
  assert.equal(validEmail("person @example.test"), false);
  assert.equal(validEmail("person@example"), false);
});

test("email verification accepts exactly eight decimal digits", () => {
  assert.equal(validEmailCode("12345678"), true);
  assert.equal(validEmailCode("00000001"), true);
  assert.equal(validEmailCode("1234567"), false);
  assert.equal(validEmailCode("123456789"), false);
  assert.equal(validEmailCode("1234abcd"), false);
});

test("authentication and WebAuthn base64url encoders replace plus and slash characters", () => {
  const bytes = new Uint8Array([251, 255]);
  assert.equal(b64url(bytes), "-_8");
  assert.equal(webauthnBase64url(bytes), "-_8");
});


test("MFA completion rechecks the forced-password-reset gate in the atomic session write", async () => {
  const source = await readFile(new URL("../src/belybuz/auth-lifecycle.js", import.meta.url), "utf8");
  assert.match(source, /UPDATE users SET email_verified_at[\s\S]*must_reset_password=0/);
  assert.match(source, /EXISTS\(SELECT 1 FROM users WHERE id=\? AND status='active' AND disabled_at IS NULL AND must_reset_password=0\)/);
});
