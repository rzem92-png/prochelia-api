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
