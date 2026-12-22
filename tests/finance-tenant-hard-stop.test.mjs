import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function fixture(memberships, { role = "gerante" } = {}) {
  const calls = [];
  const DB = {
    prepare(sql) {
      const statement = {
        sql,
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          calls.push({ sql, values: this.values, op: "first" });
          if (sql.includes("FROM sessions s")) {
            return {
              id: "manager-1",
              role,
              email: "manager@example.test",
              first_name: "Manager",
              last_name: "Test",
              phone: null,
              status: "active",
              created_at: "2026-01-01",
              updated_at: "2026-01-01",
              session_id: "session-1"
            };
          }
          return null;
        },
        async all() {
          calls.push({ sql, values: this.values, op: "all" });
          if (sql.includes("FROM organization_memberships m")) return { results: memberships };
          return { results: [] };
        },
        async run() {
          calls.push({ sql, values: this.values, op: "run" });
          throw new Error("Unscoped operational read must not write");
        }
      };
      return statement;
    }
  };
  return { env: { DB }, calls };
}

const membership = (id, role = "OWNER") => ({
  organization_id: id,
  organization_status: "active",
  membership_role: role,
  membership_status: "active"
});

function request(path) {
  return new Request("https://api.example.test" + path, {
    headers: { cookie: "prochelia_session=valid-session-token" }
  });
}

for (const [path, error] of [
  ["/api/ops/dashboard?organization_id=org-a", "TENANT_SCOPED_OPERATIONS_DASHBOARD_NOT_READY"],
  ["/api/journal?organization_id=org-a", "TENANT_SCOPED_JOURNAL_NOT_READY"]
]) {
  test(path + " fails closed for an active organization without reading global tables", async () => {
    const fx = fixture([membership("org-a")]);
    const response = await worker.fetch(request(path), fx.env);
    const body = await response.json();

    assert.equal(response.status, 503);
    assert.equal(body.error, error);
    assert.equal(body.read_enabled, false);
    assert.equal(fx.calls.some(call =>
      /FROM (operational_cases|complaints|commercial_tasks|recruitment_tasks|notification_outbox|accounting_ledger|copilot_log|activity_journal)/i.test(call.sql)
    ), false);
    assert.equal(fx.calls.some(call => /CREATE TABLE|ALTER TABLE|INSERT INTO|UPDATE\s+/i.test(call.sql)), false);
  });
}

test("unscoped operations and journal reads reject a global manager role without active membership", async () => {
  for (const path of ["/api/ops/dashboard", "/api/journal"]) {
    const fx = fixture([]);
    const response = await worker.fetch(request(path), fx.env);
    const body = await response.json();
    assert.equal(response.status, 403);
    assert.equal(body.error, "ACTIVE_ORGANIZATION_REQUIRED");
    assert.equal(fx.calls.some(call =>
      /FROM (operational_cases|complaints|commercial_tasks|recruitment_tasks|notification_outbox|accounting_ledger|copilot_log|activity_journal)/i.test(call.sql)
    ), false);
  }
});

test("unscoped operations and journal reads require explicit organization selection for multiple memberships", async () => {
  for (const path of ["/api/ops/dashboard", "/api/journal"]) {
    const fx = fixture([membership("org-a"), membership("org-b")]);
    const response = await worker.fetch(request(path), fx.env);
    const body = await response.json();
    assert.equal(response.status, 409);
    assert.equal(body.error, "ORGANIZATION_SELECTION_REQUIRED");
    assert.equal(fx.calls.some(call =>
      /FROM (operational_cases|complaints|commercial_tasks|recruitment_tasks|notification_outbox|accounting_ledger|copilot_log|activity_journal)/i.test(call.sql)
    ), false);
  }
});

test("finance-only membership cannot read owner/manager operational journal endpoints", async () => {
  for (const path of ["/api/ops/dashboard?organization_id=org-a", "/api/journal?organization_id=org-a"]) {
    const fx = fixture([membership("org-a", "FINANCE")]);
    const response = await worker.fetch(request(path), fx.env);
    const body = await response.json();
    assert.equal(response.status, 403);
    assert.equal(body.error, "ORGANIZATION_ROLE_NOT_AUTHORIZED");
    assert.equal(fx.calls.some(call =>
      /FROM (operational_cases|complaints|commercial_tasks|recruitment_tasks|notification_outbox|accounting_ledger|copilot_log|activity_journal)/i.test(call.sql)
    ), false);
  }
});
