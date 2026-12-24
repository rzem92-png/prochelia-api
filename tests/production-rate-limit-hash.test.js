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
