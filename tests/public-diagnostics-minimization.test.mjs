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
