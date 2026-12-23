import test from "node:test";
import assert from "node:assert/strict";
import { handleWebAuthnRoute } from "../src/belybuz/auth-webauthn.js";

test("WebAuthn router ignores unrelated routes", async () => {
  assert.equal(await handleWebAuthnRoute(new Request("https://example.test/api/auth/me"), {}), null);
});

test("passkey registration fails closed until RP origin and ID are configured", async () => {
  const response = await handleWebAuthnRoute(new Request("https://example.test/api/auth/passkeys/registration/options", {
    method:"POST", headers:{"content-type":"application/json"}, body:"{}"
  }), { DB:{} });
  assert.equal(response.status,503);
  assert.equal((await response.json()).error,"WEBAUTHN_NOT_CONFIGURED");
});

test("passkey login fails closed until RP origin and ID are configured", async () => {
  const response = await handleWebAuthnRoute(new Request("https://example.test/api/auth/passkey/authentication/options", {
    method:"POST", headers:{"content-type":"application/json"}, body:"{}"
  }), { DB:{} });
  assert.equal(response.status,503);
  assert.equal((await response.json()).error,"WEBAUTHN_NOT_CONFIGURED");
});
