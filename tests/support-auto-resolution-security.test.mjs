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
  assert.match(createBody, /automatic_triage:!!autoResult\?\.ok/);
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
  assert.match(body, /\?requestedSeverity:'HIGH'/);
  assert.match(body, /manager_review_required/);
  assert.match(body, /catch\(_\)/);
});


test("support case creation and mandatory audit are one checked D1 batch", () => {
  const createStart = source.indexOf("async function supportCreate(");
  const createEnd = source.indexOf("\nasync function supportAutoResolve(", createStart);
  const body = source.slice(createStart, createEnd);
  assert.match(body, /env\.DB\.batch\(\[/);
  assert.match(body, /INSERT INTO support_cases/);
  assert.match(body, /INSERT INTO support_case_events/);
  assert.match(body, /INSERT INTO activity_journal/);
  assert.match(body, /results.length!==3/);
  assert.match(body, /SUPPORT_CASE_CREATE_ATOMIC_BATCH_FAILED/);
  assert.doesNotMatch(body, /await journal|supportEvent\(/);
});

test("support auto-triage state, event and audit transition atomically", () => {
  const autoStart = source.indexOf("async function supportAutoResolve(");
  const autoEnd = source.indexOf("\nasync function supportList(", autoStart);
  const body = source.slice(autoStart, autoEnd);
  assert.match(body, /env\.DB\.batch\(\[/);
  assert.match(body, /status='WAITING_ACTION'[\s\S]*?WHERE id=\? AND status='OPEN'/);
  assert.match(body, /INSERT INTO support_case_events/);
  assert.match(body, /INSERT INTO activity_journal/);
  assert.match(body, /WHERE changes\(\)=1/);
  assert.match(body, /ATOMIC_TRIAGE_UPDATE_FAILED/);
  assert.doesNotMatch(body, /await journal|supportEvent\(/);
});

test("manager support resolution and both audit records are atomic", () => {
  const resolveStart = source.indexOf("async function supportResolve(");
  const resolveEnd = source.indexOf("\nasync function supportDashboard(", resolveStart);
  const body = source.slice(resolveStart, resolveEnd);
  assert.match(body, /env\.DB\.batch\(\[/);
  assert.match(body, /UPDATE support_cases SET status='RESOLVED'[\s\S]*?WHERE id=\? AND status=\?/);
  assert.match(body, /INSERT INTO support_case_events/);
  assert.match(body, /INSERT INTO activity_journal/);
  assert.match(body, /CASE_STATE_CONFLICT/);
  assert.match(body, /SUPPORT_CASE_RESOLVE_ATOMIC_BATCH_FAILED/);
  assert.doesNotMatch(body, /await journal|supportEvent\(/);
});

test("support schema provisions its mandatory audit table before writes", () => {
  const schemaStart = source.indexOf("async function ensureProcheliaMasterComplementSchema(");
  const schemaEnd = source.indexOf("\nfunction supportRoleAllowed(", schemaStart);
  const body = source.slice(schemaStart, schemaEnd);
  assert.match(body, /CREATE TABLE IF NOT EXISTS activity_journal/);
});

test("support case references are bound to the authenticated tenant and participant", () => {
  const createStart = source.indexOf("async function supportCreate(");
  const createEnd = source.indexOf("\nasync function supportAutoResolve(", createStart);
  const body = source.slice(createStart, createEnd);
  assert.match(body, /JOIN clients c ON c\.id=m\.client_id WHERE m\.id=\? AND c\.user_id=\?/);
  assert.match(body, /JOIN intervenants i ON i\.id=m\.intervenant_id WHERE m\.id=\? AND i\.user_id=\?/);
  assert.match(body, /owner_user_id=\?/);
  assert.match(body, /SUPPORT_REFERENCE_FORBIDDEN/);
  assert.match(body, /companyId,missionId,complaintId/);
  assert.doesNotMatch(body, /b\.company_id\|\|null,b\.mission_id\|\|null,b\.complaint_id\|\|null/);
});
