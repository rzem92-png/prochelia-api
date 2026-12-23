import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

test("mutating requests reach authentication instead of failing in the rate-limit hash", async () => {
  const calls = [];
  const bindings = [];
  const DB = {
    prepare(sql) {
      const statement = {
        bind(...values) { bindings.push(values); return statement; },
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



test("Home Services mutations use the sensitive rate-limit bucket before authentication", async () => {
  const bindings = [];
  const DB = {
    prepare(sql) {
      const statement = {
        bind(...values) { bindings.push(values); return statement; },
        async run() { return { success: true, meta: { changes: 1 } }; },
        async first() { return null; },
        async all() { return { results: [] }; }
      };
      return statement;
    }
  };
  const response = await worker.fetch(new Request("https://api.example.test/api/home-services/requests", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ service_code: "HOME_CLEAN" })
  }), { DB });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "HOME_SERVICES_PREVIEW_ONLY");
  assert.ok(bindings.some(values => values[0] === "SENSITIVE:/api/home-services/requests"));
});
