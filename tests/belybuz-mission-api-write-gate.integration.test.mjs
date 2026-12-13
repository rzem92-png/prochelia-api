import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function mockD1() {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        async run() { calls.push({ kind: "run", sql, values: [] }); return { meta: { changes: 1 } }; },
        bind(...values) {
          return {
            async first() { calls.push({ kind: "first", sql, values }); return null; },
            async run() { calls.push({ kind: "run", sql, values }); return { meta: { changes: 1 } }; },
            async all() { calls.push({ kind: "all", sql, values }); return { results: [] }; }
          };
        }
      };
    }
  };
}

test("Worker mission creation stays fail-closed even when the legacy env flag is true", async () => {
  const DB = mockD1();
  const response = await worker.fetch(
    new Request("https://worker.test/api/missions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: "mission-test", client_id: "client-test",
        prestation_id: "service-test", start_at: "2026-12-20T10:00:00Z"
      })
    }),
    { DB, MISSION_API_ENABLED: "true" }
  );

  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.write_enabled, false);
  assert.equal(body.error, "WRITE_GATE_NOT_ACTIVATED");
  assert.equal(DB.calls.some(call => /INSERT\s+INTO\s+missions/i.test(call.sql)), false);
  assert.equal(DB.calls.some(call => /UPDATE\s+missions/i.test(call.sql)), false);
});

test("Worker blocks mission validation before touching D1", async () => {
  const DB = mockD1();
  const response = await worker.fetch(
    new Request("https://worker.test/api/missions/validate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: "probe", client_id: "private-client" })
    }),
    { DB, MISSION_API_ENABLED: "true" }
  );

  assert.equal(response.status, 403);
  const body = await response.json();
  assert.equal(body.error, "AUTHENTICATED_VALIDATION_REQUIRED");
  assert.equal(body.write_enabled, false);
  assert.equal(DB.calls.length, 0);
});
