// Historical finance rate-limit test retained as skipped: #1118 intentionally
// rejects this finance route before the persistent rate limiter. Re-enable after
// approved tenant A/B E2E and removal of the temporary hard-stop.
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

test.skip("mutating requests reach authentication instead of failing in the rate-limit hash", async () => {
  const calls = [];
  const DB = {
    prepare(sql) {
      const statement = {
        bind() { return statement; },
        async run() {
          calls.push(sql);
          return { success: true, meta: { changes: 1 } };
        },
        async first() {
          calls.push(sql);
          return null;
        },
        async all() {
          calls.push(sql);
          return { results: [] };
        }
      };
      return statement;
    }
  };

  const response = await worker.fetch(new Request("https://api.example.test/api/finance/problem/resolve", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ case_id: "case-1", approve: true })
  }), { DB });

  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "UNAUTHENTICATED");
  assert.ok(calls.some(sql => sql.includes("security_rate_limits")));
});



test("finance hard-stop preempts authentication and persistent rate limiting", async () => {
  const calls = [];
  const DB = { prepare(sql) { calls.push(sql); throw new Error("blocked route must not reach D1"); } };
  const response = await worker.fetch(new Request("https://api.example.test/api/finance/problem/resolve", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ case_id: "case-1", approve: true })
  }), { DB });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "TENANT_SCOPED_FINANCE_CASE_RESOLVE_NOT_READY");
  assert.deepEqual(calls, []);
});
