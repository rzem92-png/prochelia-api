import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

const protectedHandlers = [
  "operationalExecute",
  "processActionOutbox",
  "scoreClients",
  "loyaltyUpdate",
  "qualityCreate",
  "capacityDashboard",
  "financeForecast",
  "copilotBriefing",
  "systemAudit"
];

test("unscoped operational handlers fail closed after authentication", () => {
  assert.match(source, /function tenantScopeRequiredForOperationalRoute\(\)[\s\S]*?error: 'TENANT_SCOPE_REQUIRED'[\s\S]*?write_enabled: false[\s\S]*?503[\s\S]*?cache-control': 'no-store'/);
  for (const name of protectedHandlers) {
    const start = source.indexOf(`async function ${name}(`);
    assert.notEqual(start, -1, `handler ${name} must exist`);
    const next = source.indexOf("\nasync function ", start + 1);
    const body = source.slice(start, next === -1 ? source.length : next);
    const auth = body.indexOf("requireAuthRole(");
    const gate = body.indexOf("return tenantScopeRequiredForOperationalRoute();");
    assert.ok(auth >= 0, `${name} must authenticate before the fail-closed response`);
    assert.ok(gate > auth, `${name} must fail closed after authentication`);
  }
});
