// This historical end-to-end finance rate-limit test is retained as skipped:
// #1118 intentionally rejects the route before the persistent rate limiter.
// Re-enable after approved tenant A/B E2E and removal of the temporary hard-stop.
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


import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

test("finance hard-stop preempts authentication and rate limiting until tenant A/B E2E acceptance", async () => {
  const calls = [];
  const DB = {
    prepare(sql) {
      calls.push(sql);
      throw new Error("blocked finance route must not reach D1 rate limiting or authentication");
    }
  };

  const response = await worker.fetch(new Request("https://api.example.test/api/finance/problem/resolve", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ case_id: "case-1", approve: true })
  }), { DB });

  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "TENANT_SCOPED_FINANCE_CASE_RESOLVE_NOT_READY");
  assert.deepEqual(calls, [], "the temporary hard-stop must run before the persistent rate limiter");
});

