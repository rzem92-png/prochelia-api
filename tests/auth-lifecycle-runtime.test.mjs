import test from "node:test";
import assert from "node:assert/strict";
import { handleAuthLifecycleRoute } from "../src/belybuz/auth-lifecycle.js";

test("auth lifecycle router ignores unrelated paths", async () => {
  const response = await handleAuthLifecycleRoute(new Request("https://example.test/api/auth/me"), {});
  assert.equal(response, null);
});

test("founder activation fails closed when its fixed mailbox is not configured", async () => {
  const response = await handleAuthLifecycleRoute(new Request("https://example.test/api/auth/owner/activation/start", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "founder@example.test" })
  }), { DB: {} });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "OWNER_ACTIVATION_NOT_CONFIGURED");
});

test("password recovery fails closed without a database", async () => {
  const response = await handleAuthLifecycleRoute(new Request("https://example.test/api/auth/password/forgot", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "person@example.test" })
  }), {});
  assert.equal(response.status, 503);
});

test("unrecognized methods do not dispatch account lifecycle routes", async () => {
  const response = await handleAuthLifecycleRoute(new Request("https://example.test/api/auth/password/reset", { method: "GET" }), {});
  assert.equal(response, null);
});

test("valid founder email and eight-digit code reach the challenge lookup", async () => {
  let lookedUp = false;
  const DB = {
    prepare(sql) {
      assert.match(sql, /SELECT id,code_hash FROM auth_email_challenges/);
      return {
        bind() {
          return { first: async () => { lookedUp = true; return null; } };
        }
      };
    }
  };
  const response = await handleAuthLifecycleRoute(new Request("https://example.test/api/auth/owner/activation/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: "founder@example.com",
      code: "12345678",
      first_name: "Test",
      last_name: "Founder",
      password: "A-long-test-password-2026"
    })
  }), { DB, OWNER_ACTIVATION_EMAIL: "founder@example.com" });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, "INVALID_OR_EXPIRED_CODE");
  assert.equal(lookedUp, true);
});

test("founder activation rejects non-numeric or incorrectly sized codes before database access", async () => {
  const DB = { prepare() { throw new Error("database must not be queried"); } };
  const response = await handleAuthLifecycleRoute(new Request("https://example.test/api/auth/owner/activation/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: "founder@example.com",
      code: "1234ABCD",
      first_name: "Test",
      last_name: "Founder",
      password: "A-long-test-password-2026"
    })
  }), { DB, OWNER_ACTIVATION_EMAIL: "founder@example.com" });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, "INVALID_ACTIVATION");
});
