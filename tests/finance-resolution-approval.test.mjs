import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function fixture({ role = "client", userId = "client-1", caseOwner = "client-1", caseStatus = "OPEN", severity = "HIGH", updateChanges = 1 } = {}) {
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

test("case owner cannot approve a high-severity finance resolution without manager review", async () => {
  const fx = fixture({ role: "client", userId: "client-1", caseOwner: "client-1", caseStatus: "OPEN", severity: "HIGH" });
  const { response, body } = await resolveCase(fx, true);
  assert.equal(response.status, 403);
  assert.equal(body.error, "MANAGER_APPROVAL_REQUIRED");
  assert.equal(fx.calls.some(call => call.operation === "run" && call.sql.startsWith("UPDATE finance_resolution_cases")), false);
});

test("case owner can escalate their own high-severity finance case", async () => {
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

test("prequalified automatic-resolution cases retain their owner resolution path", async () => {
  const fx = fixture({ role: "client", userId: "client-1", caseOwner: "client-1", caseStatus: "AUTO_RESOLUTION_PROPOSED", severity: "LOW" });
  const { response, body } = await resolveCase(fx, true);
  assert.equal(response.status, 200);
  assert.equal(body.status, "RESOLVED");
});

test("global FINANCE role is denied resolution access until trusted tenant context exists", async () => {
  const fx = fixture({ role: "FINANCE", userId: "finance-1", caseOwner: "client-1", caseStatus: "OPEN", severity: "CRITICAL" });
  const { response, body } = await resolveCase(fx, true);
  assert.equal(response.status, 503);
  assert.equal(body.error, "TENANT_CONTEXT_REQUIRED");
  assert.equal(fx.calls.some(call => call.operation === "batch"), false);
  assert.equal(fx.calls.some(call => call.operation === "run" && call.sql.startsWith("UPDATE finance_resolution_cases")), false);
});

test("global FINANCE role cannot attempt stale case resolution before tenant context exists", async () => {
  const fx = fixture({ role: "FINANCE", userId: "finance-1", caseOwner: "client-1", caseStatus: "OPEN", severity: "HIGH", updateChanges: 0 });
  const { response, body } = await resolveCase(fx, true);
  assert.equal(response.status, 503);
  assert.equal(body.error, "TENANT_CONTEXT_REQUIRED");
  assert.equal(fx.calls.some(call => call.operation === "batch"), false);
  assert.equal(fx.calls.some(call => call.operation === "run" && call.sql.startsWith("UPDATE finance_resolution_cases")), false);
});
