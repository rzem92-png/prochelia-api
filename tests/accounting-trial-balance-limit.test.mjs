import test from "node:test";
import assert from "node:assert/strict";
import { handleAccountingRoute } from "../src/accounting-api.js";

test("trial balance query is SQL-bounded with one sentinel row and fails closed on overflow", async () => {
  const statements = [];
  const entity = {
    id: "entity-a", tenant_id: "tenant-a", legal_name: "Entity A",
    country_code: "FR", base_currency: "EUR", status: "ACTIVE",
    created_at: "2026-01-01 00:00:00", updated_at: "2026-01-01 00:00:00"
  };
  const DB = {
    prepare(sql) {
      let params = [];
      return {
        bind(...values) { params = values; return this; },
        all() {
          statements.push(sql);
          if (sql.includes("sqlite_master")) {
            return { success: true, results: [
              { name: "accounting_entities" }, { name: "accounting_accounts" },
              { name: "accounting_journals" }, { name: "accounting_journal_lines" }
            ] };
          }
          if (sql.includes("FROM accounting_accounts a") &&
              sql.includes("LEFT JOIN accounting_journal_lines l")) {
            return { success: true, results: Array.from({ length: 501 }, (_, i) => ({
              account_id: "account-" + i, account_code: String(i),
              account_name: "Account " + i, account_type: "ASSET",
              normal_balance: "DEBIT", debit_cents: 0, credit_cents: 0
            })) };
          }
          throw new Error("Unexpected .all() query");
        },
        first() {
          if (sql.includes("FROM accounting_entities WHERE id=? AND tenant_id=?")) return entity;
          throw new Error("Unexpected .first() query");
        }
      };
    },
    batch() { return []; }
  };

  const response = await handleAccountingRoute(
    new Request("https://api.example.test/api/accounting/trial-balance?entity_id=entity-a&as_of=2026-01-31"),
    { DB },
    { user: { id: "reader-a" }, tenant: { id: "tenant-a", role: "BILLING" } }
  );

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    ok: false, error: "ACCOUNTING_TRIAL_BALANCE_UNAVAILABLE"
  });
  const query = statements.find(sql => sql.includes("FROM accounting_accounts a") &&
    sql.includes("LEFT JOIN accounting_journal_lines l"));
  assert.ok(query, "trial balance query must be executed");
  assert.match(query, /ORDER BY a\.account_code,a\.id LIMIT 501/);
});
