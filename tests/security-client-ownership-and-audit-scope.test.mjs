import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

function bodyOf(name, nextMarker) {
  const start = source.indexOf(`async function ${name}(`);
  const end = source.indexOf(nextMarker, start + 1);
  assert.notEqual(start, -1, `${name} exists`);
  assert.notEqual(end, -1, `boundary after ${name} exists`);
  return source.slice(start, end);
}

test("client mission-security resend checks the canonical client profile id", () => {
  const body = bodyOf("securityResendCodes", "async function securityClientCode");
  assert.match(body, /SELECT id FROM clients WHERE user_id=\? LIMIT 1/);
  assert.match(body, /sec\.client_id !== client\.id/);
  assert.doesNotMatch(body, /sec\.client_id!==auth\.user\.id/);
});

test("global security audit counters are restricted to the manager role", () => {
  const body = bodyOf("securityStatus", "async function ensurePaymentSchema");
  assert.match(body, /requireRole\(auth,\['gerante'\]\)/);
  assert.ok(body.indexOf("requireRole") < body.indexOf("SELECT COUNT(*) AS total FROM security_audit"));
  assert.match(body, /auth\?\.user\?'FORBIDDEN':'UNAUTHENTICATED'/);
});

test("mission code verification requires presence recorded within the five-minute window", () => {
  const body = bodyOf("securityVerifyCode", "async function securityResendCodes");
  assert.match(body, /last_presence_at >= datetime\('now', \?\)/);
  assert.match(body, /-\$\{SECURITY_PRESENCE_TTL_SECONDS\} seconds/);
  assert.match(body, /Number\(sec\.presence_fresh\)!==1/);
  assert.match(body, /FRESH_PRESENCE_CHECK_REQUIRED/);
  assert.match(body, /m\.status IN \('confirmed','accepted','in_progress'\)/);
});

test("persistent rate limiting increments atomically under concurrent requests", () => {
  const start = source.indexOf("async function productionRateLimit(request,env)");
  const end = source.indexOf("\nasync function strictProductionAudit", start + 1);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const body = source.slice(start, end);
  assert.match(body, /ON CONFLICT\(bucket,subject_hash,window_start\)/);
  assert.match(body, /DO UPDATE SET request_count=security_rate_limits\.request_count\+1/);
  assert.match(body, /RETURNING request_count/);
  assert.doesNotMatch(body, /SELECT request_count FROM security_rate_limits/);
  assert.doesNotMatch(body, /UPDATE security_rate_limits SET request_count=\?/);
});

test("cookie-authenticated writes without Origin are rejected", () => {
  const start = source.indexOf("function securityOriginAllowed(request,env)");
  const end = source.indexOf("\n\n", start + 1);
  assert.notEqual(start, -1);
  const body = source.slice(start, end);
  assert.match(body, /if\(!origin\) \{/);
  assert.match(body, /sec-fetch-site/);
  assert.match(body, /toLowerCase\(\) === 'cross-site'/);
  assert.match(body, /isMutatingMethod\(request\.method\) && !!getCookie\(request,SESSION_COOKIE\)/);
});

test("rate-limit identity never trusts a client-supplied X-Forwarded-For fallback", () => {
  const body = bodyOf("productionSubjectHash", "async function productionRateLimit");
  assert.match(body, /CF-Connecting-IP/);
  assert.match(body, /\|\| 'unknown'/);
  assert.doesNotMatch(body, /headers\.get\(['"]X-Forwarded-For['"]\)/);
});

test("login and bootstrap use stricter per-IP rate limits than general writes", () => {
  const body = bodyOf("productionRateLimit", "async function strictProductionAudit");
  assert.match(body, /path === '\/api\/auth\/login' \? 10/);
  assert.match(body, /path === '\/api\/auth\/bootstrap' \? 5/);
  assert.match(body, /sensitive \? 20 : 120/);
});

test("browser writes require an explicit CORS_ORIGIN allowlist with no legacy fallback", () => {
  const start = source.indexOf("function securityOriginAllowed(request,env)");
  const end = source.indexOf("\n\n", start + 1);
  assert.notEqual(start, -1);
  const body = source.slice(start, end);
  assert.match(body, /if\(!configured\) return false/);
  assert.match(body, /configured\.split\(/);
  assert.doesNotMatch(body, /prochelia\.pages\.dev/);
});
