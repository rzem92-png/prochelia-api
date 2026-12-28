import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { webcrypto } from "node:crypto";
import { SentinelRuntime } from "../src/sentinel/runtime.js";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

const TOKEN = "sentinel-preview-runtime-test-token-32-bytes-minimum";
const event = (overrides = {}) => ({
  event_id: "a".repeat(32),
  event_type: "HEARTBEAT",
  correlation_id: "preview-ci:sentinel-runtime",
  occurred_at: "2026-12-28T10:00:00.000Z",
  component: "API_PREVIEW",
  status: "HEALTHY",
  ...overrides
});

function makeRuntime(database, token = TOKEN) {
  let initialized;
  const sql = {
    exec(statement, ...values) {
      if (/^\s*SELECT\b/i.test(statement)) {
        const rows = database.prepare(statement).all(...values);
        return { toArray: () => rows };
      }
      if (values.length) {
        const result = database.prepare(statement).run(...values);
        return { toArray: () => [], changes: Number(result.changes) };
      }
      database.exec(statement);
      return { toArray: () => [] };
    }
  };
  const ctx = {
    storage: { sql },
    blockConcurrencyWhile(callback) {
      initialized = Promise.resolve().then(callback);
      return initialized;
    }
  };
  const runtime = new SentinelRuntime(ctx, { SENTINEL_RUNTIME_TOKEN: token });
  return { runtime, ready: initialized, database };
}

async function request(runtime, path, { method = "GET", token = TOKEN, body } = {}) {
  const headers = {};
  if (token !== null) headers.authorization = "Bearer " + token;
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await runtime.fetch(new Request("https://sentinel.internal" + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body)
  }));
  return { response, payload: await response.json() };
}

test("SENTINEL Durable Object runtime authenticates every internal endpoint", async t => {
  const database = new DatabaseSync(":memory:");
  t.after(() => database.close());
  const { runtime, ready } = makeRuntime(database);
  await ready;
  assert.equal((await request(runtime, "/internal/health", { token: null })).response.status, 401);
  assert.equal((await request(runtime, "/internal/health", { token: "short" })).response.status, 401);
  assert.equal((await request(runtime, "/internal/health")).response.status, 200);
  assert.equal((await request(runtime, "/internal/events", { method: "POST", token: null, body: event() })).response.status, 401);
});

test("SENTINEL ledger persists across runtime instances and exact replay is idempotent", async t => {
  const database = new DatabaseSync(":memory:");
  t.after(() => database.close());
  const first = makeRuntime(database);
  await first.ready;
  const created = await request(first.runtime, "/internal/events", { method: "POST", body: event() });
  assert.equal(created.response.status, 201);
  assert.equal(created.payload.duplicate, false);

  const restarted = makeRuntime(database);
  await restarted.ready;
  const replay = await request(restarted.runtime, "/internal/events", { method: "POST", body: event() });
  assert.equal(replay.response.status, 200);
  assert.equal(replay.payload.duplicate, true);
  assert.equal(replay.payload.event_id, event().event_id);

  const conflict = await request(restarted.runtime, "/internal/events", {
    method: "POST", body: event({ status: "DEGRADED" })
  });
  assert.equal(conflict.response.status, 409);
  assert.equal(conflict.payload.error, "EVENT_ID_CONFLICT");

  const health = await request(restarted.runtime, "/internal/health");
  assert.equal(health.response.status, 200);
  assert.equal(health.payload.append_only, true);
  assert.equal(health.payload.production_enabled, false);
  assert.equal(health.payload.totals.reduce((sum, row) => sum + row.total, 0), 1);
});

test("SENTINEL ledger rejects direct UPDATE and DELETE operations", async t => {
  const database = new DatabaseSync(":memory:");
  t.after(() => database.close());
  const { runtime, ready } = makeRuntime(database);
  await ready;
  const inserted = await request(runtime, "/internal/events", { method: "POST", body: event() });
  assert.equal(inserted.response.status, 201);
  assert.throws(() => database.prepare("UPDATE sentinel_events SET payload_sha256 = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' WHERE event_id = ?").run(event().event_id),
    /SENTINEL_LEDGER_APPEND_ONLY/);
  assert.throws(() => database.prepare("DELETE FROM sentinel_events WHERE event_id = ?").run(event().event_id),
    /SENTINEL_LEDGER_APPEND_ONLY/);
});

test("SENTINEL rejects unsupported methods, content types, malformed and oversized payloads", async t => {
  const database = new DatabaseSync(":memory:");
  t.after(() => database.close());
  const { runtime, ready } = makeRuntime(database);
  await ready;
  assert.equal((await request(runtime, "/internal/events")).response.status, 405);
  const wrongType = await runtime.fetch(new Request("https://sentinel.internal/internal/events", {
    method: "POST", headers: { authorization: "Bearer " + TOKEN, "content-type": "text/plain" }, body: "{}"
  }));
  assert.equal(wrongType.status, 415);
  const malformed = await runtime.fetch(new Request("https://sentinel.internal/internal/events", {
    method: "POST", headers: { authorization: "Bearer " + TOKEN, "content-type": "application/json" }, body: "{"
  }));
  assert.equal(malformed.status, 400);
  const oversized = await runtime.fetch(new Request("https://sentinel.internal/internal/events", {
    method: "POST", headers: { authorization: "Bearer " + TOKEN, "content-type": "application/json" },
    body: JSON.stringify({ ...event(), padding: "x".repeat(9000) })
  }));
  assert.equal(oversized.status, 413);
});


test("SENTINEL rejects events that fail the bounded envelope contract", async t => {
  const database = new DatabaseSync(":memory:");
  t.after(() => database.close());
  const { runtime, ready } = makeRuntime(database);
  await ready;
  const unknown = await request(runtime, "/internal/events", {
    method: "POST", body: event({ raw_logs: "must-not-be-stored" })
  });
  assert.equal(unknown.response.status, 400);
  const invalidType = await request(runtime, "/internal/events", {
    method: "POST", body: event({ event_type: "CUSTOM_EVENT" })
  });
  assert.equal(invalidType.response.status, 400);
});
