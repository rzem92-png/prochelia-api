// These legacy business-path tests are retained but skipped while #1118 blocks
// finance routes before authentication and D1. Re-enable only after approved
// Worker/D1 tenant A/B E2E and removal of the temporary hard-stop.
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function fixture({ role = "client", userId = "client-1", caseOwner = "client-1", caseStatus = "OPEN", severity = "HIGH", updateChanges = 1, membershipRole = null } = {}) {
  const calls = [];
  const DB = {
    prepare(sql) {
      const entry = { sql, values: [] };
      const statement = {
        sql,
        bind(...values) { entry.values = values; return statement; },
        async run() {
          calls.push({ ...entry, operation: "run" });
          return { success: true, meta: { changes: updateChanges } };
        },
        async first() {
          calls.push({ ...entry, operation: "first" });
          if (sql.includes("FROM sessions s")) {
            return {
              id: userId,
              role,
              email: userId + "@example.test",
              first_name: "Test",
              last_name: "User",
              phone: null,
              status: "active",
              created_at: "2026-01-01 00:00:00",
              updated_at: "2026-01-01 00:00:00",
              session_id: "session-1"
            };
          }
          if (sql.includes("FROM finance_resolution_cases")) {
            return {
              id: "case-1",
              user_id: caseOwner,
              role: "CLIENT",
              issue_type: "PAYMENT_FAILED",
              status: caseStatus,
              severity,
              description: "Test finance case",
              proposed_solution: "Review the transaction"
            };
          }
          return null;
        },
        async all() {
          calls.push({ ...entry, operation: "all" });
          if (sql.includes("FROM organization_memberships")) return { results: membershipRole ? [{ organization_id: "org-a", organization_status: "active", membership_role: membershipRole, membership_status: "active" }] : [] };
          if (sql.startsWith("PRAGMA table_info(")) {
            const columns = {
              finance_workspace_entries: ["id","user_id","role","entry_type","direction","amount_cents","currency","label","reference_type","reference_id","status","metadata_json","created_at","updated_at","tenant_id"],
              finance_export_log: ["id","user_id","role","format","period_start","period_end","row_count","created_at","tenant_id"],
              finance_resolution_cases: ["id","user_id","role","issue_type","status","severity","description","proposed_solution","resolution","amount_cents","reference_id","metadata_json","created_at","resolved_at","tenant_id"],
              payment_transactions: ["id","client_id","intervenant_id","tenant_id"],
              payment_wallet_ledger: ["id","user_id","entry_type","available_delta_cents","pending_delta_cents","reserved_delta_cents","paid_delta_cents","tenant_id"],
              payout_requests: ["id","user_id","tenant_id"],
              activity_journal: ["id","tenant_id"]
            };
            const table = sql.slice("PRAGMA table_info(".length, -1);
            return { results: (columns[table] || []).map(name => ({ name })) };
          }
          return { results: [] };
        }
      };
      return statement;
    },
    async batch(statements) {
      calls.push({ sql: "BATCH", statements, operation: "batch" });
      return [
        { meta: { changes: updateChanges } },
        { meta: { changes: updateChanges === 1 ? 1 : 0 } }
      ];
    }
  };
  return { env: { DB }, calls };
}

async function resolveCase(fx, approve) {
  const request = new Request("https://api.example.test/api/finance/problem/resolve", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: "prochelia_session=valid-session-token"
    },
    body: JSON.stringify({ case_id: "case-1", approve })
  });
  const response = await worker.fetch(request, fx.env);
  return { response, body: await response.json() };
}

test.skip("case owner cannot approve a high-severity finance resolution without manager review", async () => {
  const fx = fixture({ role: "client", userId: "client-1", caseOwner: "client-1", caseStatus: "OPEN", severity: "HIGH" });
  const { response, body } = await resolveCase(fx, true);
  assert.equal(response.status, 403);
  assert.equal(body.error, "MANAGER_APPROVAL_REQUIRED");
  assert.equal(fx.calls.some(call => call.operation === "run" && call.sql.startsWith("UPDATE finance_resolution_cases")), false);
});

test.skip("case owner can escalate their own high-severity finance case", async () => {
  const fx = fixture({ role: "client", userId: "client-1", caseOwner: "client-1", caseStatus: "OPEN", severity: "HIGH" });
  const { response, body } = await resolveCase(fx, false);
  assert.equal(response.status, 200);
  assert.equal(body.status, "ESCALATED");
  const batch = fx.calls.find(call => call.operation === "batch");
  assert.ok(batch);
  assert.match(batch.statements[0].sql, /^UPDATE finance_resolution_cases/);
  assert.ok(batch.statements[1].sql.includes("INSERT INTO activity_journal"));
  assert.ok(batch.statements[1].sql.includes("WHERE changes()=1"));
});

test.skip("prequalified automatic-resolution cases retain their owner resolution path", async () => {
  const fx = fixture({ role: "client", userId: "client-1", caseOwner: "client-1", caseStatus: "AUTO_RESOLUTION_PROPOSED", severity: "LOW" });
  const { response, body } = await resolveCase(fx, true);
  assert.equal(response.status, 200);
  assert.equal(body.status, "RESOLVED");
});

test.skip("FINANCE role may approve a high-severity case owned by another user", async () => {
  const fx = fixture({ role: "FINANCE", userId: "finance-1", caseOwner: "client-1", caseStatus: "OPEN", severity: "CRITICAL", membershipRole: "FINANCE" });
  const { response, body } = await resolveCase(fx, true);
  assert.equal(response.status, 200);
  assert.equal(body.status, "RESOLVED");
});


test.skip("concurrent finance case state change prevents a stale resolution update", async () => {
  const fx = fixture({ role: "FINANCE", userId: "finance-1", caseOwner: "client-1", caseStatus: "OPEN", severity: "HIGH", updateChanges: 0, membershipRole: "FINANCE" });
  const { response, body } = await resolveCase(fx, true);
  assert.equal(response.status, 409);
  assert.equal(body.error, "CASE_STATE_CHANGED");
  const batch = fx.calls.find(call => call.operation === "batch");
  assert.ok(batch);
  assert.match(batch.statements[0].sql, /^UPDATE finance_resolution_cases/);
  assert.ok(batch.statements[1].sql.includes("INSERT INTO activity_journal"));
  assert.ok(batch.statements[1].sql.includes("WHERE changes()=1"));
});

import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function fixture() {
  const calls = [];
  return {
    calls,
    env: { DB: { prepare(sql) { calls.push(sql); throw new Error("finance hard-stop must run before D1"); } } }
  };
}

async function resolveCase(fx, { role = "client", approve = true } = {}) {
  const response = await worker.fetch(new Request("https://api.example.test/api/finance/problem/resolve", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: "prochelia_session=valid-session-token",
      "x-test-role": role
    },
    body: JSON.stringify({ case_id: "case-1", approve })
  }), fx.env);
  return { response, body: await response.json() };
}

test("finance case resolution remains blocked before authentication and D1 until tenant A/B E2E acceptance", async () => {
  for (const scenario of [
    { role: "client", approve: true },
    { role: "client", approve: false },
    { role: "FINANCE", approve: true },
    { role: "gerante", approve: true }
  ]) {
    const fx = fixture();
    const { response, body } = await resolveCase(fx, scenario);
    assert.equal(response.status, 503);
    assert.equal(body.error, "TENANT_SCOPED_FINANCE_CASE_RESOLVE_NOT_READY");
    assert.equal(body.read_enabled, false);
    assert.equal(body.write_enabled, false);
    assert.deepEqual(fx.calls, [], "blocked finance resolution must not query or mutate D1");
  }
});

