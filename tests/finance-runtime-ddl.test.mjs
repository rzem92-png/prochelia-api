import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

function extractFunction(name, nextMarker) {
  const start = source.indexOf(`function ${name}(`);
  const asyncStart = source.indexOf(`async function ${name}(`);
  const actualStart = start < 0 ? asyncStart : asyncStart < 0 ? start : Math.min(start, asyncStart);
  assert.notEqual(actualStart, -1, `missing function ${name}`);
  const end = source.indexOf(nextMarker, actualStart);
  assert.notEqual(end, -1, `missing boundary after ${name}`);
  return source.slice(actualStart, end);
}

test("finance schema readiness probe is read-only and migration-managed", () => {
  assert.match(source, /async function financeWorkspaceSchemaStatus\(env\)/);
  const probe = extractFunction("financeWorkspaceSchemaStatus", "function financeRoleAllowed");
  assert.match(probe, /SELECT name FROM sqlite_master WHERE type='table'/);
  assert.doesNotMatch(probe, /CREATE\s+(TABLE|INDEX)|\.run\s*\(/i);
  assert.match(probe, /finance_workspace_entries/);
  assert.match(probe, /finance_export_log/);
  assert.match(probe, /finance_resolution_cases/);
});

test("finance authentication never creates schema at request time", () => {
  const auth = extractFunction("financeAuth", "function financeMoney");
  assert.doesNotMatch(auth, /ensureFinanceWorkspaceSchema|CREATE\s+(TABLE|INDEX)|\.run\s*\(/i);
  assert.match(auth, /financeWorkspaceSchemaStatus/);
  assert.match(auth, /FINANCE_SCHEMA_NOT_READY/);
  assert.match(auth, /FINANCE_SCHEMA_UNAVAILABLE/);
  assert.match(auth, /},503\)/);
});

test("legacy request-time finance DDL helper is absent", () => {
  assert.doesNotMatch(source, /ensureFinanceWorkspaceSchema/);
});


test("Finance manager dashboards and exports fail closed until tenant scope exists", () => {
  const rows = extractFunction("financeRowsForUser", "function financeSummaryFromRows");
  assert.match(rows, /FINANCE_TENANT_SCOPE_REQUIRED/);
  assert.doesNotMatch(rows, /WHERE 1=1/);
  assert.match(rows, /finance_workspace_entries WHERE user_id=\?/);
  assert.match(rows, /payout_requests WHERE user_id=\?/);
  assert.match(rows, /FINANCE_USER_SCOPE_REQUIRED/);
  assert.match(rows, /\['CLIENT','INTERVENANT'\]\.includes\(role\)/);
  assert.doesNotMatch(rows, /catch\s*\(_\)\s*\{\s*\}/);
  assert.doesNotMatch(rows, /payments = \[\];[\s\S]*catch/);
  const dashboard = extractFunction("financeDashboard", "async function financeExport");
  const exportRoute = extractFunction("financeExport", "async function financeEntryCreate");
  assert.match(dashboard, /FINANCE_TENANT_SCOPE_REQUIRED/);
  assert.match(exportRoute, /FINANCE_TENANT_SCOPE_REQUIRED/);
});

test("Finance case reads and updates are constrained to the authenticated owner", () => {
  const resolve = extractFunction("financeProblemResolve", "async function handleFinanceWorkspace");
  assert.match(resolve, /WHERE id=\? AND user_id=\? LIMIT 1/);
  assert.match(resolve, /bind\(id,auth\.user\.id\)/);
  assert.match(resolve, /WHERE id=\? AND user_id=\?/);
  assert.match(resolve, /bind\(status,resolution,id,auth\.user\.id\)/);
  assert.doesNotMatch(resolve, /const manager=|if\(!owner&&!manager\)/);
});


test("all Finance POST mutation routes fail closed before any ledger or case write", () => {
  const dispatcher = extractFunction("handleFinanceWorkspace", "async function handleCommercialRecruitment");
  const guard = dispatcher.indexOf("tenantGatedMutations");
  assert.notEqual(guard, -1, "missing centralized Finance mutation gate");
  for (const path of [
    "/api/finance/entry",
    "/api/finance/problem",
    "/api/finance/problem/resolve"
  ]) assert.ok(dispatcher.includes(path), `missing gated route ${path}`);
  assert.ok(guard < dispatcher.indexOf("financeEntryCreate"), "guard must precede entry handler");
  assert.ok(guard < dispatcher.indexOf("financeProblemCreate"), "guard must precede case-create handler");
  assert.ok(guard < dispatcher.indexOf("financeProblemResolve"), "guard must precede case-resolve handler");
  assert.match(dispatcher, /FINANCE_TENANT_SCOPE_REQUIRED/);
  assert.match(dispatcher, /write_enabled:\s*false/);
  assert.match(dispatcher, /},\s*503\)/);
  assert.match(dispatcher, /const auth = await financeAuth\(request, env\)/);
});
