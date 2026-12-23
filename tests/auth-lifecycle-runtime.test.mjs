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


test("password reset revokes sessions only when the password update succeeded", async () => {
  const challengeId = "challenge-reset-test";
  const code = "12345678";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${challengeId}:${code}`));
  const challenge = {
    id: challengeId,
    user_id: "user-reset-test",
    code_hash: Buffer.from(digest).toString("base64url")
  };
  const batchStatements = [];
  const DB = {
    prepare(sql) {
      return {
        sql,
        args: [],
        bind(...args) { this.args = args; return this; },
        async first() {
          if (sql.includes("SELECT id,user_id,code_hash FROM auth_email_challenges")) return challenge;
          if (sql.includes("SELECT id FROM users WHERE id=? AND password_hash=?")) return { id: challenge.user_id };
          return null;
        },
        async run() { return {}; }
      };
    },
    async batch(statements) { batchStatements.push(...statements); return []; }
  };
  const response = await handleAuthLifecycleRoute(new Request("https://example.test/api/auth/password/reset", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "person@example.com", code, password: "A-new-long-password-2026" })
  }), { DB });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).password_changed, true);
  const sessionDelete = batchStatements.find(s => s.sql.includes("DELETE FROM sessions"));
  const familyRevoke = batchStatements.find(s => s.sql.includes("UPDATE auth_session_families"));
  assert.match(sessionDelete.sql, /EXISTS\(SELECT 1 FROM users WHERE id=\? AND password_hash=\?\)/);
  assert.match(familyRevoke.sql, /EXISTS\(SELECT 1 FROM users WHERE id=\? AND password_hash=\?\)/);
  assert.deepEqual(sessionDelete.args.slice(0, 2), [challenge.user_id, challenge.user_id]);
  assert.deepEqual(familyRevoke.args.slice(0, 2), [challenge.user_id, challenge.user_id]);
});
