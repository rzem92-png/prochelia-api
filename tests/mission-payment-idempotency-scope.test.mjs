import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
const start = source.indexOf("async function createMissionPayment(request, env) {");
const end = source.indexOf("\nasync function finalizeMissionPayment", start);
assert.notEqual(start, -1, "createMissionPayment must exist");
assert.ok(end > start, "createMissionPayment must have a stable boundary");
const body = source.slice(start, end);

test("mission payment parties are bound to the server-owned mission record", () => {
  assert.match(body, /SELECT id,client_id,intervenant_id FROM missions WHERE id=\? LIMIT 1/);
  assert.match(body, /mission\.client_id!==clientId\|\|mission\.intervenant_id!==intervenantId/);
  assert.ok(body.indexOf("MISSION_PARTIES_MISMATCH") < body.indexOf("INSERT INTO payment_transactions"));
});

test("idempotent mission-payment replay requires an exact semantic payload match", () => {
  assert.match(body, /row\.mission_id===missionId/);
  assert.match(body, /row\.client_id===clientId/);
  assert.match(body, /row\.intervenant_id===intervenantId/);
  assert.match(body, /Number\(row\.gross_cents\)===gross/);
  assert.match(body, /Number\(row\.commission_cents\)===commission/);
  assert.match(body, /row\.currency==='EUR'/);
  assert.match(body, /IDEMPOTENCY_KEY_PAYLOAD_CONFLICT/);
});

test("concurrent mission-payment retries re-read the unique idempotency key", () => {
  assert.match(body, /catch \(error\) \{[\s\S]*?const raced=await env\.DB\.prepare\('SELECT \* FROM payment_transactions WHERE idempotency_key=\? LIMIT 1'\)/);
  assert.match(body, /if\(!matchesPayload\(raced\)\) return json\(\{ok:false,error:'IDEMPOTENCY_KEY_PAYLOAD_CONFLICT'/);
});

test("mission-payment idempotency keys are bounded", () => {
  assert.match(body, /idem\.length>200/);
});
