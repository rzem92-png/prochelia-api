import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

function between(start, end) {
  const from = source.indexOf(start);
  assert.notEqual(from, -1, `missing source marker: ${start}`);
  const to = source.indexOf(end, from + start.length);
  assert.notEqual(to, -1, `missing end marker: ${end}`);
  return source.slice(from, to);
}

test("session cookie is host-only, HttpOnly, Secure and same-site", () => {
  const cookie = between("function sessionCookie(", "async function createSession(");
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Lax/);
  assert.doesNotMatch(cookie, /Domain=/i);
});

test("login returns the session as a cookie and never serializes a bearer token", () => {
  const login = between("async function login(", "async function logout(");
  assert.match(login, /createSession\(env, user\.id\)/);
  assert.match(login, /'set-cookie':\s*sessionCookie\(token\)/);
  assert.match(login, /user:\s*safeUser\(user\)/);
  assert.match(login, /session:\s*\{\s*authenticated:\s*true/);
  assert.doesNotMatch(login, /\btoken\s*:/);
});

test("session lookup trusts only the HttpOnly cookie, not a caller-supplied role or bearer header", () => {
  const lookup = between("async function getSessionUser(", "function requireRole(");
  assert.match(lookup, /getCookie\(request, SESSION_COOKIE\)/);
  assert.match(lookup, /WHERE s\.token_hash = \?/);
  assert.doesNotMatch(lookup, /Authorization|Bearer/);
});

test("logout invalidates the cookie-backed session and expires the browser cookie", () => {
  const logout = between("async function logout(", "async function me(");
  assert.match(logout, /getCookie\(request, SESSION_COOKIE\)/);
  assert.match(logout, /DELETE FROM sessions WHERE token_hash = \?/);
  assert.match(logout, /sessionCookie\('', 0\)/);
});
