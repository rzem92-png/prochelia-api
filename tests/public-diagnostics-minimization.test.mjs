import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

function blockBetween(startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.notEqual(start, -1, `missing marker: ${startMarker}`);
  assert.notEqual(end, -1, `missing marker: ${endMarker}`);
  return source.slice(start, end);
}

test("public readiness exposes only a generic health result", () => {
  const body = blockBetween("if (url.pathname === '/api/readiness')", "if (url.pathname === '/api/info')");
  assert.match(body, /SELECT 1 AS ok/);
  assert.doesNotMatch(body, /sqlite_master|missions_schema|users_schema|database:|version:|writes:/);
  assert.match(body, /catch \{/);
  assert.match(body, /return json\(\{ ok: false, ready: false \}, 503\)/);
});

test("public info does not enumerate protected routes or infrastructure state", () => {
  const body = blockBetween("if (url.pathname === '/api/info')", "return json({ ok: false, error: 'NOT_FOUND'");
  assert.match(body, /service: 'BELYBUZ'/);
  assert.match(body, /status: 'AVAILABLE'/);
  assert.doesNotMatch(body, /routes:|database:|version:|payments|security\/|core\/schema|missions\/schema/);
});

test("not-found response uses the current BELYBUZ service identity", () => {
  assert.match(source, /error: 'NOT_FOUND', service: 'BELYBUZ'/);
});

test("public health endpoint does not expose database binding or build metadata", () => {
  const start = source.indexOf("async function health(env)");
  const end = source.indexOf("\n}", start) + 2;
  assert.notEqual(start, -1);
  const body = source.slice(start, end);
  assert.match(body, /SELECT 1 AS ok/);
  assert.match(body, /result\?\.ok === 1 \? json\(\{ ok: true \}\) : json\(\{ ok: false \}, 503\)/);
  assert.match(body, /catch \{\s+return json\(\{ ok: false \}, 503\);/);
  assert.doesNotMatch(body, /database:|service:|version:|D1|env\.DB\s*\}/);
});
