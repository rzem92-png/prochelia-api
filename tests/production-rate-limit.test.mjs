import test from "node:test";
import assert from "node:assert/strict";
import { productionRateLimit } from "../src/index.js";

function fakeDb(counterValue) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      const statement = {
        bind(...values) { statement.values = values; return statement; },
        async first() {
          calls.push({ kind: "first", sql, values: statement.values || [] });
          if (sql.includes("RETURNING request_count")) return counterValue;
          throw new Error("Unexpected first(): " + sql);
        },
        async run() {
          calls.push({ kind: "run", sql, values: statement.values || [] });
          return { meta: { changes: 1 } };
        }
      };
      return statement;
    }
  };
}

test("sensitive mutation rate limit uses one atomic D1 upsert and blocks above threshold", async () => {
  const DB = fakeDb({ request_count: 21 });
  const request = new Request("https://api.example.test/api/auth/login", {
    method: "POST",
    headers: { "cf-connecting-ip": "203.0.113.10", "content-type": "application/json" },
    body: JSON.stringify({ email: "fixture@example.invalid" })
  });

  const result = await productionRateLimit(request, { DB });
  assert.equal(result.ok, false);
  assert.equal(result.response.status, 429);
  assert.equal(result.response.headers.get("retry-after") !== null, true);
  assert.equal((await result.response.json()).error, "RATE_LIMITED");

  const counter = DB.calls.find(call => call.sql.includes("RETURNING request_count"));
  assert.ok(counter, "counter must be returned by the atomic statement");
  assert.match(counter.sql, /INSERT INTO security_rate_limits/);
  assert.match(counter.sql, /ON CONFLICT\(bucket,subject_hash,window_start\) DO UPDATE/);
  assert.match(counter.sql, /request_count=security_rate_limits\.request_count\+1/);
  assert.doesNotMatch(DB.calls.map(call => call.sql).join("\n"), /SELECT request_count FROM security_rate_limits/);
  assert.doesNotMatch(DB.calls.map(call => call.sql).join("\n"), /UPDATE security_rate_limits SET request_count/);
  assert.ok(DB.calls.some(call => call.sql.includes("INSERT INTO production_security_events")));
});

test("sensitive mutation at the exact limit is allowed", async () => {
  const DB = fakeDb({ request_count: 20 });
  const request = new Request("https://api.example.test/api/auth/login", {
    method: "POST",
    headers: { "cf-connecting-ip": "203.0.113.11" },
    body: "{}"
  });
  const result = await productionRateLimit(request, { DB });
  assert.deepEqual(result, { ok: true });
});

test("read-only requests do not touch the rate-limit database", async () => {
  let calls = 0;
  const result = await productionRateLimit(
    new Request("https://api.example.test/api/auth/status", { method: "GET" }),
    { DB: { prepare() { calls += 1; throw new Error("must not query D1"); } } }
  );
  assert.deepEqual(result, { ok: true });
  assert.equal(calls, 0);
});

test("missing atomic counter result fails closed", async () => {
  const DB = fakeDb(null);
  const request = new Request("https://api.example.test/api/payments/payout", {
    method: "POST",
    headers: { "cf-connecting-ip": "203.0.113.12" },
    body: "{}"
  });
  await assert.rejects(() => productionRateLimit(request, { DB }), /RATE_LIMIT_COUNTER_UNAVAILABLE/);
});


test("Cloudflare edge limiter rejects a burst before any D1 query", async () => {
  let edgeCalls = 0;
  let d1Calls = 0;
  let observedKey = "";
  const result = await productionRateLimit(
    new Request("https://api.example.test/api/auth/login", {
      method: "POST",
      headers: { "cf-connecting-ip": "203.0.113.20" },
      body: "{}"
    }),
    {
      BELYBUZ_EDGE_SENSITIVE_LIMITER: {
        async limit({ key }) {
          edgeCalls += 1;
          observedKey = key;
          return { success: false };
        }
      },
      DB: { prepare() { d1Calls += 1; throw new Error("D1 must not be touched after edge block"); } }
    }
  );
  assert.equal(edgeCalls, 1);
  assert.match(observedKey, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(d1Calls, 0);
  assert.equal(result.ok, false);
  assert.equal(result.response.status, 429);
  assert.equal((await result.response.json()).error, "EDGE_RATE_LIMITED");
});

test("edge limiter failure falls back to the durable atomic D1 limiter", async () => {
  const DB = fakeDb({ request_count: 1 });
  let edgeCalls = 0;
  const result = await productionRateLimit(
    new Request("https://api.example.test/api/auth/login", {
      method: "POST",
      headers: { "cf-connecting-ip": "203.0.113.21" },
      body: "{}"
    }),
    {
      BELYBUZ_EDGE_SENSITIVE_LIMITER: {
        async limit() { edgeCalls += 1; throw new Error("edge binding unavailable"); }
      },
      DB
    }
  );
  assert.equal(edgeCalls, 1);
  assert.deepEqual(result, { ok: true });
  assert.ok(DB.calls.some(call => call.sql.includes("RETURNING request_count")));
});

test("general mutations use only the general edge limiter with a derived key", async () => {
  const DB = fakeDb({ request_count: 1 });
  let generalCalls = 0;
  let sensitiveCalls = 0;
  let observedKey = "";
  const result = await productionRateLimit(
    new Request("https://api.example.test/api/organizations", {
      method: "POST",
      headers: { "cf-connecting-ip": "203.0.113.30" },
      body: "{}"
    }),
    {
      BELYBUZ_EDGE_GENERAL_LIMITER: {
        async limit({ key }) {
          generalCalls += 1;
          observedKey = key;
          return { success: true };
        }
      },
      BELYBUZ_EDGE_SENSITIVE_LIMITER: {
        async limit() { sensitiveCalls += 1; return { success: true }; }
      },
      DB
    }
  );

  assert.deepEqual(result, { ok: true });
  assert.equal(generalCalls, 1);
  assert.equal(sensitiveCalls, 0);
  assert.match(observedKey, /^[A-Za-z0-9_-]{43}$/);
  assert.ok(DB.calls.some(call => call.sql.includes("RETURNING request_count")));
});
