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
