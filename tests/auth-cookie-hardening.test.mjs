import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
const start = source.indexOf("function getCookie(request, name) {");
const end = source.indexOf("\n}\n", start);
assert.notEqual(start, -1, "getCookie must exist");
assert.notEqual(end, -1, "getCookie must be a complete function");
const implementation = source.slice(start, end + 3);
const getCookie = runInNewContext(`(${implementation})`);

function request(cookie) {
  return { headers: { get(name) { return name.toLowerCase() === "cookie" ? cookie : null; } } };
}

test("malformed percent-encoding in the session cookie fails closed", () => {
  assert.equal(getCookie(request("prochelia_session=%E0%A4%A"), "prochelia_session"), null);
});

test("valid encoded session cookie is decoded without changing the token", () => {
  assert.equal(getCookie(request("other=x; prochelia_session=abc%2D123"), "prochelia_session"), "abc-123");
});

test("missing session cookie remains unauthenticated", () => {
  assert.equal(getCookie(request("other=x"), "prochelia_session"), null);
});

test("duplicate session cookies fail closed instead of selecting parser-dependent value", () => {
  assert.equal(getCookie(request("prochelia_session=first; prochelia_session=second"), "prochelia_session"), null);
  assert.equal(getCookie(request("other=x; prochelia_session=first; prochelia_session=second"), "prochelia_session"), null);
});

test("session cookie is host-scoped, HttpOnly, Secure and SameSite=Lax", () => {
  const start = source.indexOf("function sessionCookie(token, maxAge = SESSION_TTL_SECONDS) {");
  const end = source.indexOf("\n}\n", start);
  assert.notEqual(start, -1, "sessionCookie must exist");
  assert.notEqual(end, -1, "sessionCookie must be complete");
  const body = source.slice(start, end + 3);
  assert.match(body, /Path=\//);
  assert.match(body, /HttpOnly/);
  assert.match(body, /Secure/);
  assert.match(body, /SameSite=Lax/);
  assert.match(body, /Max-Age=\$\{maxAge\}/);
});

test("session resolver rejects expired sessions and inactive accounts", () => {
  const start = source.indexOf("async function getSessionUser(request, env) {");
  const end = source.indexOf("\n}\n", start);
  assert.notEqual(start, -1, "getSessionUser must exist");
  assert.notEqual(end, -1, "getSessionUser must be complete");
  const body = source.slice(start, end + 3);
  assert.match(body, /s\.expires_at > CURRENT_TIMESTAMP/);
  assert.match(body, /if \(row\.status !== 'active'\) return null/);
  assert.match(body, /s\.token_hash = \?/);
});


test("cookie-authenticated mutations require an explicit trusted Origin", () => {
  const start = source.indexOf("function securityOriginAllowed(request,env){");
  const end = source.indexOf("\n}\n", start);
  assert.notEqual(start, -1, "securityOriginAllowed must exist");
  assert.notEqual(end, -1, "securityOriginAllowed must be complete");
  const body = source.slice(start, end + 3);
  const isMutatingMethod = method => ["POST", "PUT", "PATCH", "DELETE"].includes(method);
  const clean = value => typeof value === "string" ? value.trim() : "";
  const check = runInNewContext(`(${body})`, {
    isMutatingMethod,
    clean,
    getCookie,
    SESSION_COOKIE: "prochelia_session"
  });
  const req = (method, origin, cookie, fetchSite = null) => ({
    method,
    headers: {
      get(name) {
        const key = name.toLowerCase();
        if (key === "origin") return origin;
        if (key === "cookie") return cookie;
        if (key === "sec-fetch-site") return fetchSite;
        return null;
      }
    }
  });
  const env = { CORS_ORIGIN: "https://app.example.test, https://admin.example.test" };
  assert.equal(check(req("POST", "https://app.example.test", "prochelia_session=abc"), env), true);
  assert.equal(check(req("POST", "https://app.example.test", "prochelia_session=abc", "cross-site"), env), false);
  assert.equal(check(req("POST", "https://app.example.test", "prochelia_session=abc", "same-origin"), env), true);
  assert.equal(check(req("POST", "https://app.example.test", "prochelia_session=abc", "same-site"), env), true);
  assert.equal(check(req("POST", "https://app.example.test", null, "cross-site"), env), false);
  assert.equal(check(req("POST", "https://evil.example", "prochelia_session=abc"), env), false);
  assert.equal(check(req("POST", null, "prochelia_session=abc"), env), false);
  assert.equal(check(req("POST", null, null), env), true);
  assert.equal(check(req("POST", "https://app.example.test", "prochelia_session=abc"), {}), false);
  assert.equal(check(req("GET", "https://evil.example", "prochelia_session=abc"), env), false);
});

test("origin rejection runs before persistent rate limiting", () => {
  const guard = source.indexOf("if (isMutatingMethod(preflightMethod) && !securityOriginAllowed(request,env))");
  const limiter = source.indexOf("const rate=await productionRateLimit(request,env)", guard);
  assert.notEqual(guard, -1, "mutating Origin guard must exist");
  assert.ok(limiter > guard, "Origin guard must run before rate-limit database access");
});
