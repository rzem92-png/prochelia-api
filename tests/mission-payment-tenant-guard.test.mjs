import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
const start = source.indexOf("async function createMissionPayment(request, env) {");
const end = source.indexOf("\nasync function finalizeMissionPayment", start);
assert.ok(start >= 0 && end > start, "createMissionPayment must have a stable boundary");
const handler = source.slice(start, end);

test("mission payment creation fails closed until tenant authorization is implemented", () => {
  assert.match(handler, /MISSION_TENANT_AUTHORIZATION_NOT_CONFIGURED/);
  assert.match(handler, /write_enabled:\s*false/);
  assert.match(handler, /\}, 503\)/);
});

test("global manager role alone cannot write mission payment transactions", () => {
  assert.match(handler, /requireRole\(auth, \['gerante'\]\)/);
  assert.doesNotMatch(handler, /INSERT INTO payment_transactions/);
  assert.doesNotMatch(handler, /INSERT INTO payment_audit/);
  assert.doesNotMatch(handler, /ensurePaymentSchema\(env\)/);
});

test("unauthenticated and unauthorized callers are rejected before the fail-closed response", () => {
  assert.ok(handler.indexOf("getSessionUser(request, env)") < handler.indexOf("MISSION_TENANT_AUTHORIZATION_NOT_CONFIGURED"));
  assert.match(handler, /auth\?\.user \? 'FORBIDDEN' : 'UNAUTHENTICATED'/);
});
