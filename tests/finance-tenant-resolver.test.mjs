import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function fixture() {
  const calls = [];
  return {
    calls,
    env: { DB: { prepare(sql) { calls.push(sql); throw new Error("finance hard-stop must run before D1"); } } }
  };
}

test("finance tenant resolver stays unreachable while the dashboard hard-stop is active", async () => {
  for (const headers of [
    {},
    { "x-organization-id": "org-a" },
    { "x-organization-id": "org-b" }
  ]) {
    for (const search of ["", "?organization_id=org-a", "?organization_id=org-b"]) {
      const fx = fixture();
      const response = await worker.fetch(new Request(
        "https://api.example.test/api/finance/dashboard" + search,
        { headers: { cookie: "prochelia_session=valid-session-token", ...headers } }
      ), fx.env);
      const body = await response.json();
      assert.equal(response.status, 503);
      assert.equal(body.error, "TENANT_SCOPED_FINANCE_DASHBOARD_NOT_READY");
      assert.equal(body.read_enabled, false);
      assert.equal(body.write_enabled, false);
      assert.deepEqual(fx.calls, [], "organization selection must not bypass the pre-auth hard-stop");
    }
  }
});

test("finance hard-stop remains effective when D1 is unavailable", async () => {
  const response = await worker.fetch(new Request("https://api.example.test/api/finance/dashboard"), {});
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.error, "TENANT_SCOPED_FINANCE_DASHBOARD_NOT_READY");
  assert.equal(body.read_enabled, false);
  assert.equal(body.write_enabled, false);
});
