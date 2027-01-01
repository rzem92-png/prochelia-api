import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("Gérante password reset uses one D1 transaction for OTP, password and sessions", () => {
  const start = source.indexOf("async function resetGerantePassword");
  const end = source.indexOf("\nasync function authStatus", start);
  assert.notEqual(start, -1, "password reset handler must exist");
  assert.notEqual(end, -1, "password reset handler boundary must exist");
  const handler = source.slice(start, end);
  const claim = handler.indexOf("UPDATE gerante_email_codes SET consumed_at=CURRENT_TIMESTAMP");
  const passwordUpdate = handler.indexOf("UPDATE users SET password_hash");
  assert.ok(claim >= 0, "verified OTP must be claimed");
  assert.ok(passwordUpdate > claim, "OTP claim must happen before credential update");
  assert.match(handler, /consumed_at IS NULL/);
  assert.match(handler, /verified_at IS NOT NULL/);
  assert.match(handler, /expires_at>CURRENT_TIMESTAMP/);
  assert.match(handler, /RETURNING id/);
  assert.match(handler, /VERIFICATION_ALREADY_USED_OR_ACCOUNT_UNAVAILABLE/);\n  assert.match(handler, /env\\.DB\\.batch\\(\\[/);\n  assert.match(handler, /PASSWORD_RESET_NOT_COMMITTED/);
});

test("Gérante reset revokes existing sessions after a successful password change", () => {
  const start = source.indexOf("async function resetGerantePassword");
  const end = source.indexOf("\nasync function authStatus", start);
  const handler = source.slice(start, end);
  assert.match(handler, /DELETE FROM sessions WHERE user_id=/);
  assert.ok(handler.indexOf("DELETE FROM sessions WHERE user_id=") > handler.indexOf("UPDATE users SET password_hash"));
});

test("Gérante OTP endpoints remain routed only through their dedicated POST handlers", () => {
  assert.match(source, /url\.pathname === '\/api\/auth\/email-code'[\s\S]*?requestGeranteCode\(request,env\)/);
  assert.match(source, /url\.pathname === '\/api\/auth\/verify-email-code'[\s\S]*?verifyGeranteCode\(request,env\)/);
  assert.match(source, /url\.pathname === '\/api\/auth\/reset-password'[\s\S]*?resetGerantePassword\(request,env\)/);
});

test("Gérante bootstrap creates the first manager and consumes its OTP in one D1 batch", () => {
  const start = source.indexOf("async function bootstrap(");
  const end = source.indexOf("// BELYBUZ Gérante email verification", start);
  const handler = source.slice(start, end);
  assert.match(handler, /env\\.DB\\.batch\\(\\[/);
  assert.match(handler, /INSERT INTO users[\\s\\S]*gerante_email_codes/);
  assert.match(handler, /UPDATE gerante_email_codes[\\s\\S]*EXISTS \\(SELECT 1 FROM users WHERE id=\\? AND role='gerante'\\)/);
  assert.match(handler, /BOOTSTRAP_ALREADY_USED_OR_CODE_INVALID/);
});

test("Gérante reset gates password update and session revocation on the claimed OTP", () => {
  const start = source.indexOf("async function resetGerantePassword");
  const end = source.indexOf("\\nasync function authStatus", start);
  const handler = source.slice(start, end);
  assert.match(handler, /UPDATE users SET password_hash[\\s\\S]*EXISTS \\(SELECT 1 FROM gerante_email_codes/);
  assert.match(handler, /DELETE FROM sessions[\\s\\S]*EXISTS \\(SELECT 1 FROM gerante_email_codes/);
  assert.match(handler, /GERANTE_PASSWORD_RESET_BATCH_FAILED/);
});
