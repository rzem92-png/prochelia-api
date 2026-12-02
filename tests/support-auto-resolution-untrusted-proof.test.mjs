import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

test("support auto-resolution never trusts a client-supplied execution_verified flag", () => {
  const start = source.indexOf("async function supportAutoResolve(");
  assert.ok(start >= 0, "supportAutoResolve must exist");
  const end = source.indexOf("\nasync function ", start + 1);
  const body = source.slice(start, end < 0 ? source.length : end);

  assert.match(body, /const verified\s*=\s*false\s*;/,
    "automatic closure must remain disabled until a server-side execution receipt exists");
  assert.doesNotMatch(body, /context\s*\?\.\s*execution_verified|context\s*\.\s*execution_verified/,
    "request-controlled context must never be treated as execution evidence");
  assert.match(body, /status='WAITING_ACTION'/,
    "unverified actions must remain open and waiting for verified execution");
});
