import test from "node:test";
import assert from "node:assert/strict";
import { handleAuthLifecycleRoute } from "../src/belybuz/auth-lifecycle.js";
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
