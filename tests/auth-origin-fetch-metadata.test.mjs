import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
const start = source.indexOf("function isMutatingMethod(method)");
const end = source.indexOf("\n}\n", source.indexOf("function securityOriginAllowed", start));
assert.notEqual(start, -1, "mutation method helper must exist");
assert.notEqual(end, -1, "origin guard must be complete");
const implementation = source.slice(start, end + 3);
const guard = runInNewContext(`(() => {
  const SESSION_COOKIE = "prochelia_session";
  function clean(value) { return typeof value === "string" ? value.trim() : value; }
  function getCookie(request, name) {
    const raw = request.headers.get("cookie") || "";
    for (const part of raw.split(";")) {
      const idx = part.indexOf("=");
      if (idx >= 0 && part.slice(0, idx).trim() === name) return part.slice(idx + 1).trim();
    }
    return null;
  }
  ${implementation}
  return securityOriginAllowed;
})()`);

function request(method, headers = {}) {
  const normalized = Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]));
  return { method, headers: { get(name) { return normalized[name.toLowerCase()] ?? null; } } };
}

test("blocks originless cross-site mutations even without a session cookie", () => {
  assert.equal(guard(request("POST", { "sec-fetch-site": "cross-site" }), { CORS_ORIGIN: "https://app.example" }), false);
  assert.equal(guard(request("DELETE", { "sec-fetch-site": "Cross-Site" }), { CORS_ORIGIN: "https://app.example" }), false);
});

test("keeps explicitly allowlisted cross-origin frontend mutations working", () => {
  assert.equal(guard(request("POST", { origin: "https://app.example", "sec-fetch-site": "cross-site" }), { CORS_ORIGIN: "https://app.example" }), true);
});

test("keeps non-browser originless API calls compatible when no session cookie is present", () => {
  assert.equal(guard(request("POST", { "content-type": "application/json" }), { CORS_ORIGIN: "https://app.example" }), true);
});

test("rejects originless cookie-authenticated mutations", () => {
  assert.equal(guard(request("POST", { cookie: "prochelia_session=token" }), { CORS_ORIGIN: "https://app.example" }), false);
});

test("does not apply mutation-only Fetch Metadata rejection to safe reads", () => {
  assert.equal(guard(request("GET", { "sec-fetch-site": "cross-site" }), { CORS_ORIGIN: "https://app.example" }), true);
});
