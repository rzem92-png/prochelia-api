import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

test("support auto-resolution never trusts request context as execution proof", () => {
  const start = source.indexOf("async function supportAutoResolve(");
  assert.ok(start >= 0, "supportAutoResolve must exist");
  const end = source.indexOf("\nasync function ", start + 1);
  const body = source.slice(start, end < 0 ? source.length : end);

  assert.match(body, /supportAutoResolve\(env,caseId,actorId,actorRole,scenario\)/,
    "the helper must not accept caller-controlled context");
  assert.doesNotMatch(body, /execution_verified|context\s*\?\./,
    "request-controlled values must never be treated as execution evidence");
  assert.match(body, /status='WAITING_ACTION'/,
    "unverified actions must remain open and waiting for verified execution");
  assert.match(body, /NO_VERIFIED_DOWNSTREAM_ACTION/,
    "the reason for withholding closure must be explicit");
  assert.doesNotMatch(body, /status='RESOLVED'/,
    "this preflight must not close a case without a server-side execution receipt");
});
