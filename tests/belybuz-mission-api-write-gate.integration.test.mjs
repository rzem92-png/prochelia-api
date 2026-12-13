import test from "node:test";
import { webcrypto } from "node:crypto";
globalThis.crypto ??= webcrypto;
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import worker from "../src/index.js";

test("Worker refuses mission writes when D1 is unavailable, before route execution", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/api/missions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: "mission-test", client_id: "client-test",
        prestation_id: "service-test", start_at: "2026-12-20T10:00:00Z"
      })
    }),
    { MISSION_API_ENABLED: "true" }
  );

  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.error, "DATABASE_UNAVAILABLE");
  assert.equal(body.database, false);
});

test("Worker blocks mission validation before touching D1", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/api/missions/validate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: "probe", client_id: "private-client" })
    }),
    { MISSION_API_ENABLED: "true" }
  );

  assert.equal(response.status, 403);
  const body = await response.json();
  assert.equal(body.error, "AUTHENTICATED_VALIDATION_REQUIRED");
  assert.equal(body.write_enabled, false);
});

test("legacy mission write flag cannot activate writes in the route implementation", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const start = source.indexOf("async function postMissions");
  const end = source.indexOf("\nasync function login", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const body = source.slice(start, end);
  assert.match(body, /write_enabled:\s*false/);
  assert.match(body, /WRITE_GATE_NOT_ACTIVATED/);
  assert.match(body, /MISSION_API_NOT_ACTIVATED/);
  assert.doesNotMatch(body, /INSERT\s+INTO\s+missions/i);
});


test("Worker routes payment status through the authenticated payment handler", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/api/payments/status", { method: "GET" }),
    {}
  );

  assert.equal(response.status, 401);
  const body = await response.json();
  assert.equal(body.error, "UNAUTHENTICATED");
});

test("Worker keeps payment webhook unavailable when persistent rate-limit storage is absent", async () => {
  const response = await worker.fetch(
    new Request("https://worker.test/api/payments/webhook", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: "evt-test", type: "payment_succeeded" })
    }),
    {}
  );

  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.error, "DATABASE_UNAVAILABLE");
});


function createRateLimitOnlyDb() {
  const statements = [];
  return {
    statements,
    prepare(sql) {
      statements.push(String(sql));
      return {
        bind() { return this; },
        async first() { return null; },
        async run() { return { meta: { changes: 1 } }; },
        async all() { return { results: [] }; }
      };
    }
  };
}

async function signWebhookBody(body, secret) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return Buffer.from(signature).toString("base64url");
}

test("Worker verifies signed payment webhook but refuses settlement until atomic ledger exists", async () => {
  const db = createRateLimitOnlyDb();
  const secret = "test-webhook-secret-only-for-unit-test";
  const body = JSON.stringify({ id: "evt-paid-1", type: "payment_succeeded", provider: "test" });
  const signature = await signWebhookBody(body, secret);

  const response = await worker.fetch(
    new Request("https://worker.test/api/payments/webhook", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-prochelia-signature": signature
      },
      body
    }),
    { DB: db, PAYMENT_WEBHOOK_SECRET: secret }
  );

  assert.equal(response.status, 503);
  const result = await response.json();
  assert.equal(result.error, "ATOMIC_SETTLEMENT_LEDGER_REQUIRED");
  assert.equal(result.retryable, true);
  assert.equal(db.statements.some(sql => /CREATE TABLE IF NOT EXISTS payment_transactions/i.test(sql)), false);
  assert.equal(db.statements.some(sql => /INSERT INTO payment_webhook_events/i.test(sql)), false);
});

test("Worker rejects an invalid payment webhook signature before payment schema access", async () => {
  const db = createRateLimitOnlyDb();
  const response = await worker.fetch(
    new Request("https://worker.test/api/payments/webhook", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-prochelia-signature": "invalid"
      },
      body: JSON.stringify({ id: "evt-forged", type: "payment_succeeded" })
    }),
    { DB: db, PAYMENT_WEBHOOK_SECRET: "test-webhook-secret-only-for-unit-test" }
  );

  assert.equal(response.status, 401);
  const result = await response.json();
  assert.equal(result.error, "INVALID_WEBHOOK_SIGNATURE");
  assert.equal(db.statements.some(sql => /CREATE TABLE IF NOT EXISTS payment_transactions/i.test(sql)), false);
});
