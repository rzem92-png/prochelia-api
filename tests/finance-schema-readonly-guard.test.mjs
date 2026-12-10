import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { financeWorkspaceSchemaReady } from "../src/index.js";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("finance schema readiness is read-only and matches migration 0009", () => {
  const start = source.indexOf("export async function financeWorkspaceSchemaReady(env) {");
  const end = source.indexOf("\nfunction financeRoleAllowed", start);
  const helper = source.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(helper, /sqlite_master/);
  for (const name of ["finance_workspace_entries","finance_export_log","finance_resolution_cases","idx_finance_workspace_user","idx_finance_workspace_ref","idx_finance_export_user","idx_finance_resolution_user"]) {
    assert.ok(helper.includes(name), `missing migration object ${name}`);
  }
  assert.equal(/CREATE\\s+(TABLE|INDEX)/i.test(helper), false);
  assert.match(helper, /catch\\s*\\(_\\)/);
  assert.match(source, /FINANCE_SCHEMA_MIGRATION_REQUIRED/);
  assert.equal(source.includes("ensureFinanceWorkspaceSchema"), false);
});

function schemaDb(rows, shouldThrow = false) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        async all() {
          calls.push(sql);
          if (shouldThrow) throw new Error("sqlite_master unavailable");
          return { results: rows };
        }
      };
    }
  };
}

const required = [
  ["table","finance_workspace_entries"],["table","finance_export_log"],["table","finance_resolution_cases"],
  ["index","idx_finance_workspace_user"],["index","idx_finance_workspace_ref"],
  ["index","idx_finance_export_user"],["index","idx_finance_resolution_user"]
].map(([type,name]) => ({type,name}));

test("finance schema readiness succeeds only when all migration objects exist", async () => {
  const DB = schemaDb(required);
  assert.equal(await financeWorkspaceSchemaReady({DB}), true);
  assert.equal(DB.calls.length, 1);
  assert.match(DB.calls[0], /sqlite_master/);
});

test("finance schema readiness fails closed for missing objects or unavailable D1", async () => {
  assert.equal(await financeWorkspaceSchemaReady({DB:schemaDb(required.slice(0,-1))}), false);
  assert.equal(await financeWorkspaceSchemaReady({}), false);
  const DB = schemaDb([], true);
  assert.equal(await financeWorkspaceSchemaReady({DB}), false);
});
