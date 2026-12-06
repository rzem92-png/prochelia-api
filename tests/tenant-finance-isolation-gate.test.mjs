import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function guardedEnv() {
  let dbCalls = 0;
  return {
    env: {
      DB: {
        prepare() {
          dbCalls += 1;
          throw new Error("Database access must not occur before tenant finance scope exists");
        }
      }
    },
    getDbCalls: () => dbCalls
  };
}

test("global finance summary is blocked before any database access", async () => {
  const guarded = guardedEnv();
  const response = await worker.fetch(
    new Request("https://api.example.test/api/finance/summary"),
    guarded.env
  );
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.error, "TENANT_FINANCE_ISOLATION_REQUIRED");
  assert.equal(body.read_enabled, false);
  assert.equal(guarded.getDbCalls(), 0);
});

test("global finance forecast is blocked before any database access", async () => {
  const guarded = guardedEnv();
  const response = await worker.fetch(
    new Request("https://api.example.test/api/finance/forecast", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}"
    }),
    guarded.env
  );
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.error, "TENANT_FINANCE_ISOLATION_REQUIRED");
  assert.equal(body.write_enabled, false);
  assert.equal(guarded.getDbCalls(), 0);
});
