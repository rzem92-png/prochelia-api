import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

function functionBody(name, nextName) {
  const start = source.indexOf(`async function ${name}(`);
  const end = source.search(new RegExp(`\\n(?:async )?function ${nextName}\\(`));
  assert.notEqual(start, -1, `${name} exists`);
  assert.notEqual(end, -1, `${nextName} boundary exists`);
  return source.slice(start, end);
}

test("core schema diagnostics require an authenticated manager before D1 access", () => {
  const body = functionBody("coreAccountsSchema", "missionsSchema");
  assert.match(body, /getSessionUser\(request, env\)/);
  assert.match(body, /requireRole\(auth, \['gerante'\]\)/);
  assert.ok(body.indexOf("requireRole") < body.indexOf("if (!env.DB)"));
  assert.match(body, /'UNAUTHENTICATED'/);
  assert.match(body, /'FORBIDDEN'/);
});

test("mission schema diagnostics require an authenticated manager before D1 access", () => {
  const body = functionBody("missionsSchema", "validatePayload");
  assert.match(body, /getSessionUser\(request, env\)/);
  assert.match(body, /requireRole\(auth, \['gerante'\]\)/);
  assert.ok(body.indexOf("requireRole") < body.indexOf("if (!env.DB)"));
  assert.match(body, /'UNAUTHENTICATED'/);
  assert.match(body, /'FORBIDDEN'/);
});

test("schema routes pass the request into their authorization boundary", () => {
  assert.match(source, /url\.pathname === '\/api\/core\/schema'[\s\S]{0,250}coreAccountsSchema\(request, env\)/);
  assert.match(source, /url\.pathname === '\/api\/missions\/schema'[\s\S]{0,250}missionsSchema\(request, env\)/);
});
