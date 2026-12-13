import test from "node:test";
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
