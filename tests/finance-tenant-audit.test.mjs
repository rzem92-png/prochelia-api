import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("tenant finance audit inserts require and persist the organization id", () => {
  const start = source.indexOf("async function journal(");
  const end = source.indexOf("async function copilotRecommend(", start);
  assert.ok(start >= 0 && end > start);
  const journal = source.slice(start, end);
  assert.match(journal, /if \(tenantId\)/);
  assert.match(journal, /getTableColumns\(env, 'activity_journal'\)/);
  assert.match(journal, /TENANT_AUDIT_SCHEMA_NOT_READY/);
  assert.match(journal, /metadata_json,tenant_id\)/);
  assert.match(journal, /JSON\.stringify\(metadata\),tenantId/);
});

test("every finance write records the same tenant used by its finance authorization", () => {
  const start = source.indexOf("async function financeExport(");
  const end = source.indexOf("async function handleFinanceWorkspace(", start);
  assert.ok(start >= 0 && end > start);
  const financeWrites = source.slice(start, end);
  for (const action of [
    "FINANCE_EXPORT",
    "FINANCE_ENTRY_CREATE",
    "FINANCE_PROBLEM_CREATE",
    "FINANCE_PROBLEM_RESOLVE"
  ]) {
    const at = financeWrites.indexOf(action);
    assert.ok(at >= 0, "missing audit action " + action);
    const callEnd = financeWrites.indexOf(";", at);
    const call = financeWrites.slice(at, callEnd);
    assert.match(call, /auth\.tenantContext\?\.organization_id\|\|null/);
  }
});

test("finance schema gate requires tenant columns on all finance sources and the audit journal", () => {
  const start = source.indexOf("async function ensureFinanceWorkspaceSchema(");
  const end = source.indexOf("function financePersonalRoleAllowed(", start);
  assert.ok(start >= 0 && end > start);
  const schema = source.slice(start, end);
  for (const table of [
    "finance_workspace_entries",
    "finance_export_log",
    "finance_resolution_cases",
    "payment_transactions",
    "payment_wallet_ledger",
    "payout_requests",
    "activity_journal"
  ]) {
    assert.match(schema, new RegExp(table + ":"));
    assert.match(schema.slice(schema.indexOf(table), schema.indexOf(table) + 500), /tenant_id/);
  }
});
