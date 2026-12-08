import test from "node:test";
import assert from "node:assert/strict";
import { getCookie } from "../src/index.js";

test("session cookie parser returns a decoded valid cookie value", () => {
  const request = new Request("https://api.example.test/api/auth/me", {
    headers: { cookie: "other=value; prochelia_session=abc%2Fdef%3D; theme=dark" }
  });
  assert.equal(getCookie(request, "prochelia_session"), "abc/def=");
});

test("session cookie parser treats malformed percent encoding as an invalid credential", () => {
  const request = new Request("https://api.example.test/api/auth/me", {
    headers: { cookie: "prochelia_session=%E0%A4%A" }
  });
  assert.equal(getCookie(request, "prochelia_session"), null);
});

test("session cookie parser does not match a similarly named cookie", () => {
  const request = new Request("https://api.example.test/api/auth/me", {
    headers: { cookie: "x_prochelia_session=attacker; prochelia_session=valid" }
  });
  assert.equal(getCookie(request, "prochelia_session"), "valid");
});
