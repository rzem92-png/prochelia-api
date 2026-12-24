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

async function resolveCase(fx, { role = "client", approve = true } = {}) {
  const response = await worker.fetch(new Request("https://api.example.test/api/finance/problem/resolve", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: "prochelia_session=valid-session-token",
      "x-test-role": role
    },
    body: JSON.stringify({ case_id: "case-1", approve })
  }), fx.env);
  return { response, body: await response.json() };
}

test("finance case resolution remains blocked before authentication and D1 until tenant A/B E2E acceptance", async () => {
  for (const scenario of [
    { role: "client", approve: true },
    { role: "client", approve: false },
    { role: "FINANCE", approve: true },
    { role: "gerante", approve: true }
  ]) {
    const fx = fixture();
    const { response, body } = await resolveCase(fx, scenario);
    assert.equal(response.status, 503);
    assert.equal(body.error, "TENANT_SCOPED_FINANCE_CASE_RESOLVE_NOT_READY");
    assert.equal(body.read_enabled, false);
    assert.equal(body.write_enabled, false);
    assert.deepEqual(fx.calls, [], "blocked finance resolution must not query or mutate D1");
  }
});
