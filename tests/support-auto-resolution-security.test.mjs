import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
const start = source.indexOf("async function supportAutoResolve(");
const end = source.indexOf("\nasync function supportList(", start);
const body = source.slice(start, end);

test("support case auto-resolution never trusts requester-controlled execution_verified", () => {
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  assert.doesNotMatch(body, /execution_verified/);
  assert.doesNotMatch(body, /status\s*=\s*'RESOLVED'/);
  assert.match(body, /status='WAITING_ACTION'/);
  assert.match(body, /requires_manager=1/);
  assert.match(body, /TRUSTED_DOWNSTREAM_EXECUTION_NOT_IMPLEMENTED/);
});

test("support case closure remains behind the manager resolution route", () => {
  const resolveStart = source.indexOf("async function supportResolve(");
  const resolveEnd = source.indexOf("\nasync function supportDashboard(", resolveStart);
  const resolveBody = source.slice(resolveStart, resolveEnd);
  assert.match(resolveBody, /MANAGER_APPROVAL_REQUIRED/);
  assert.match(resolveBody, /status='RESOLVED'/);
});

test("support cases are never reported as automatically resolved without a trusted executor", () => {
  const createStart = source.indexOf("async function supportCreate(");
  const createEnd = source.indexOf("\nasync function supportAutoResolve(", createStart);
  const createBody = source.slice(createStart, createEnd);
  assert.match(createBody, /automatic_triage:!!auto/);
  assert.match(createBody, /automatic_resolution:false/);
  assert.match(createBody, /manager_approval_required:true/);
});

test("support case closure uses a compare-and-set status transition", () => {
  const resolveStart = source.indexOf("async function supportResolve(");
  const resolveEnd = source.indexOf("\nasync function supportDashboard(", resolveStart);
  const resolveBody = source.slice(resolveStart, resolveEnd);
  assert.match(resolveBody, /CASE_ALREADY_CLOSED/);
  assert.match(resolveBody, /WHERE id=\? AND status=\?/);
  assert.match(resolveBody, /CASE_STATE_CONFLICT/);
});

test("support incident severity is allowlisted and malformed resolution rules fail closed", () => {
  const createStart = source.indexOf("async function supportCreate(");
  const createEnd = source.indexOf("\nasync function supportAutoResolve(", createStart);
  const body = source.slice(createStart, createEnd);
  assert.match(body, /\['CRITICAL','HIGH','MEDIUM','LOW'\]\.includes\(requestedSeverity\)/);
  assert.match(body, /: 'HIGH'/);
  assert.match(body, /manager_review_required/);
  assert.match(body, /catch\(_\)/);
});
