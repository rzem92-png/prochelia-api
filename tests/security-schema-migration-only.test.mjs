import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("security schema readiness is read-only and requires every canonical migration object", () => {
  const start = source.indexOf("async function securitySchemaReady(env) {");
  const end = source.indexOf("\nfunction securitySchemaUnavailableResponse()", start);
  const helper = source.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(helper, /sqlite_master/);
  for (const name of ["identity_verifications","trusted_devices","mission_security","mission_security_attempts","security_audit","idx_identity_verifications_user","idx_mission_security_intervenant","idx_security_attempts_security","idx_security_audit_mission"]) {
    assert.ok(helper.includes(name), `missing readiness object ${name}`);
  }
  assert.equal(/CREATE\s+(TABLE|INDEX)/i.test(helper), false, "request-time schema check must never mutate DDL");
  assert.match(helper, /catch\s*\{/);
  assert.match(source, /SECURITY_SCHEMA_MIGRATION_REQUIRED/);
});

test("all security routes check canonical schema before performing route work", () => {
  for (const name of ["securityIdentityStart","securityIdentityApprove","securityPresence","securityVerifyCode","securityResendCodes","securityStatus"]) {
    const start = source.indexOf(`async function ${name}(request, env) {`);
    const end = source.indexOf("\nasync function ", start + 10);
    const route = source.slice(start, end < 0 ? source.length : end);
    assert.ok(start >= 0, `missing route ${name}`);
    assert.match(route, /securitySchemaReady\(env\)/, `${name} must check migration readiness`);
    assert.match(route, /securitySchemaUnavailableResponse\(\)/);
    assert.equal(route.includes("ensureSecuritySchema"), false);
  }
});
