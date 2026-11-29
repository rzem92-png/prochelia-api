import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
const infoStart = source.indexOf("if (url.pathname === '/api/info'");
assert.notEqual(infoStart, -1, "GET /api/info handler must remain present");
const infoEnd = source.indexOf("\n  }\n\n  return json({ ok: false, error: 'NOT_FOUND'", infoStart);
assert.notEqual(infoEnd, -1, "API info handler boundary must be found");
const infoBlock = source.slice(infoStart, infoEnd);
const routesMatch = infoBlock.match(/routes:\s*\[([\s\S]*?)\]/);
assert.ok(routesMatch, "API info must expose a route list");
const advertised = [...routesMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

test("API info does not advertise unregistered payment endpoints", () => {
  assert.equal(advertised.some((path) => path.startsWith("/api/payments/")), false);
});

test("payment capability is explicitly fail-closed and not live", () => {
  assert.match(infoBlock, /payments:\s*\{[^}]*available:\s*false/);
  assert.match(infoBlock, /routes_registered:\s*false/);
  assert.match(infoBlock, /sandbox_e2e:\s*'NOT_VERIFIED'/);
  assert.match(infoBlock, /live_enabled:\s*false/);
  assert.match(infoBlock, /release_gate:\s*'NO_GO'/);
});

test("payment handlers have no route registration in the main dispatch", () => {
  const dispatchStart = source.indexOf("async function handleBase");
  const dispatchEnd = source.indexOf("/* ============================================================", dispatchStart);
  assert.notEqual(dispatchStart, -1, "main dispatch must be found");\n  assert.notEqual(dispatchEnd, -1, "main dispatch end marker must be found");\n  const dispatch = source.slice(dispatchStart, dispatchEnd);
  assert.doesNotMatch(dispatch, /url\.pathname\s*===\s*['"]\/api\/payments\//);
});
