import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, webcrypto } from "node:crypto";
import { readFile } from "node:fs/promises";
import { hashLoginRateLimitSubject } from "../src/index.js";

globalThis.crypto ??= webcrypto;

const pepper = "test-only-auth-rate-limit-pepper-at-least-32-chars";
const email = "  User.Example@Example.COM  ";

test("login account limiter uses keyed HMAC over normalized account identity", async () => {
  const canonical = "prochelia:auth-login:v1:user.example@example.com";
  const expected = createHmac("sha256", pepper).update(canonical, "utf8").digest("hex");
  assert.equal(await hashLoginRateLimitSubject(pepper, email), expected);
});

test("login account pseudonym is stable for equivalent normalized addresses and secret-specific", async () => {
  const a = await hashLoginRateLimitSubject(pepper, email);
  const b = await hashLoginRateLimitSubject(pepper, "user.example@example.com");
  const c = await hashLoginRateLimitSubject(pepper + "-rotated", email);
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.doesNotMatch(a, /user\.example/i);
});

test("login account pseudonym rejects missing/weak pepper and invalid email", async () => {
  await assert.rejects(() => hashLoginRateLimitSubject("", email), /AUTH_RATE_LIMIT_SECRET_OR_EMAIL_INVALID/);
  await assert.rejects(() => hashLoginRateLimitSubject("short", email), /AUTH_RATE_LIMIT_SECRET_OR_EMAIL_INVALID/);
  await assert.rejects(() => hashLoginRateLimitSubject(pepper, "not-an-email"), /AUTH_RATE_LIMIT_SECRET_OR_EMAIL_INVALID/);
});

test("production login limiter combines atomic IP and HMAC account buckets and fails closed without pepper", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const start = source.indexOf("async function productionRateLimit(request,env){");
  const end = source.indexOf("\n}\n\nasync function strictProductionAudit", start);
  assert.notEqual(start, -1);
  assert.ok(end > start);
  const implementation = source.slice(start, end);
  assert.match(implementation, /path === '\/api\/auth\/login' \? 10/);
  assert.match(implementation, /request\.clone\(\)\.json\(\)/);
  assert.match(implementation, /AUTH_RATE_LIMIT_PEPPER/);
  assert.match(implementation, /AUTH_ACCOUNT:\/api\/auth\/login/);
  assert.match(implementation, /accountWindowSeconds=15\*60/);
  assert.match(implementation, /accountLimit=40/);
  assert.match(implementation, /ON CONFLICT\(bucket,subject_hash,window_start\)/);
  assert.match(implementation, /AUTH_RATE_LIMIT_GUARD_UNAVAILABLE/);
  assert.match(implementation, /scope:'pseudonymous_account'/);
  assert.doesNotMatch(implementation, /INSERT INTO security_rate_limits[^\n]*email/i);
  const auditStart = source.indexOf('async function strictProductionAudit(request,env){');
  const auditEnd = source.indexOf('const __procheliaProductionSafetyHandle', auditStart);
  assert.ok(auditEnd > auditStart);
  const audit = source.slice(auditStart, auditEnd);
  assert.match(audit, /code:'AUTH_RATE_LIMIT_PEPPER'/);
  assert.match(audit, /'AUTH_RATE_LIMIT_PEPPER'/);
});
