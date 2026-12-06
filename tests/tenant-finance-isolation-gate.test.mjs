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

const routes = [
  ["GET", "/api/finance/summary"],
  ["POST", "/api/finance/forecast"],
  ["GET", "/api/finance/dashboard"],
  ["GET", "/api/finance/export?format=csv"],
  ["POST", "/api/finance/entry"],
  ["POST", "/api/finance/problem"],
  ["POST", "/api/finance/problem/resolve"]
];

for (const [method, path] of routes) {
  test(`${method} ${path.split("?")[0]} is blocked before any database access`, async () => {
    const guarded = guardedEnv();
    const init = method === "POST"
      ? { method, headers: { "content-type": "application/json" }, body: "{}" }
      : { method };
    const response = await worker.fetch(
      new Request(`https://api.example.test${path}`, init),
      guarded.env
    );
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.error, "TENANT_FINANCE_ISOLATION_REQUIRED");
    assert.equal(body.read_enabled, false);
    assert.equal(body.write_enabled, false);
    assert.equal(guarded.getDbCalls(), 0);
  });
}
