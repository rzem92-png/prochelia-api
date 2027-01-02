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
  assert.ok(handler.includes("env.DB.batch(["));
  assert.ok(handler.includes("UPDATE gerante_email_codes"));
  assert.ok(handler.includes("UPDATE users SET password_hash"));
  assert.ok(handler.includes("DELETE FROM sessions"));
  assert.ok(handler.includes("VERIFICATION_ALREADY_USED_OR_ACCOUNT_UNAVAILABLE"));
  assert.ok(handler.includes("PASSWORD_RESET_NOT_COMMITTED"));
});

test("Gérante bootstrap creates the first manager and consumes its OTP in one D1 batch", () => {
  const start = source.indexOf("async function bootstrap(");
  const end = source.indexOf("// BELYBUZ Gérante email verification", start);
  const handler = source.slice(start, end);
  assert.ok(handler.includes("env.DB.batch(["));
  assert.ok(handler.includes("INSERT INTO users"));
  assert.ok(handler.includes("UPDATE gerante_email_codes"));
  assert.ok(handler.includes("BOOTSTRAP_ALREADY_USED_OR_CODE_INVALID"));
});

test("Gérante reset gates password update and session revocation on the claimed OTP", () => {
  const start = source.indexOf("async function resetGerantePassword");
  const end = source.indexOf("\nasync function authStatus", start);
  const handler = source.slice(start, end);
  assert.ok(handler.includes("EXISTS (SELECT 1 FROM gerante_email_codes"));
  assert.ok(handler.includes("GERANTE_PASSWORD_RESET_BATCH_FAILED"));
});

test("Gérante OTP endpoints remain routed only through their dedicated POST handlers", () => {
  assert.ok(source.includes("url.pathname === '/api/auth/email-code'"));
  assert.ok(source.includes("url.pathname === '/api/auth/verify-email-code'"));
  assert.ok(source.includes("url.pathname === '/api/auth/reset-password'"));
});
