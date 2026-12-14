import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import worker from "../src/index.js";

globalThis.crypto ??= webcrypto;

function request(method = "POST", body = {}) {
  return new Request("https://api.example.test/api/demo/clients", {
    method,
    headers: { "content-type": "application/json" },
    body: method === "GET" ? undefined : JSON.stringify(body)
  });
}

function emptyDb() {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      calls.push(sql);
      return {
        bind() { return this; },
        async first() {
          if (sql.includes("RETURNING request_count")) return { request_count: 1 };
          return null;
        },
        async run() { return { success: true, meta: { changes: 1 } }; }
      };
    }
  };
}

test("demo client provisioning is disabled unless Preview explicitly opts in", async () => {
  const DB = emptyDb();
  const response = await worker.fetch(request(), { DB, BELYBUZ_DEMO_PROVISIONING: "false" });
  assert.equal(response.status, 404);
  assert.equal((await response.json()).error, "NOT_FOUND");
  assert.equal(DB.calls.some(sql => /INSERT INTO users|INSERT INTO clients/.test(sql)), false);
});

test("demo client provisioning is POST-only", async () => {
  const DB = emptyDb();
  const response = await worker.fetch(request("GET"), { DB, BELYBUZ_DEMO_PROVISIONING: "true" });
  assert.equal(response.status, 405);
  assert.equal((await response.json()).error, "METHOD_NOT_ALLOWED");
  assert.equal(DB.calls.some(sql => /INSERT INTO users|INSERT INTO clients/.test(sql)), false);
});

test("demo client provisioning requires an authenticated session", async () => {
  const DB = emptyDb();
  const response = await worker.fetch(request(), { DB, BELYBUZ_DEMO_PROVISIONING: "true" });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "UNAUTHENTICATED");
  assert.equal(DB.calls.some(sql => /INSERT INTO users|INSERT INTO clients/.test(sql)), false);
});
