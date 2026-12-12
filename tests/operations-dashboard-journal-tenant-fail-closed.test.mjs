import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

for (const name of ["getOperationsDashboard", "getJournal", "pricingQuote", "financeSummary", "setPhase"]) {
  test(`${name} authenticates then denies unscoped cross-tenant reads or writes before database access`, () => {
    const start = source.indexOf(`async function ${name}(`);
    assert.notEqual(start, -1, `handler ${name} must exist`);
    const next = source.indexOf("\nasync function ", start + 1);
    const body = source.slice(start, next === -1 ? source.length : next);
    const auth = body.indexOf("requireAuthRole(");
    const deny = body.indexOf("return tenantScopeRequiredForOperationalRoute();");
    assert.ok(auth >= 0, "authentication must run");
    assert.ok(deny > auth, "tenant denial must follow authentication");
    const dbRead = body.search(/env\.DB\.prepare\(|\.prepare\(/);
    assert.ok(dbRead === -1 || deny < dbRead, "no cross-tenant database read may precede the tenant denial");
    assert.match(body, /write_enabled:\s*false|tenantScopeRequiredForOperationalRoute/);
  });
}
