import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const columns = {
  finance_workspace_entries: ["id","user_id","role","entry_type","direction","amount_cents","currency","label","reference_type","reference_id","status","metadata_json","created_at","updated_at","tenant_id"],
  finance_export_log: ["id","user_id","role","format","period_start","period_end","row_count","created_at","tenant_id"],
  finance_resolution_cases: ["id","user_id","role","issue_type","status","severity","description","proposed_solution","resolution","amount_cents","reference_id","metadata_json","created_at","resolved_at","tenant_id"],
  payment_transactions: ["id","client_id","intervenant_id","tenant_id"],
  payment_wallet_ledger: ["id","user_id","entry_type","available_delta_cents","pending_delta_cents","reserved_delta_cents","paid_delta_cents","tenant_id"],
  payout_requests: ["id","user_id","tenant_id"],
  activity_journal: ["id","tenant_id"],
  operational_cases: ["id","status","auto_mode","tenant_id"],
  complaints: ["id","status","tenant_id"],
  commercial_tasks: ["id","status","tenant_id"],
  recruitment_tasks: ["id","status","tenant_id"],
  notification_outbox: ["id","status","tenant_id"],
  accounting_ledger: ["id","direction","amount_cents","tenant_id"],
  copilot_log: ["id","tenant_id"]
};

function fixture(memberships, { missingTenantColumn = null, role = "gerante", allowWrites = false } = {}) {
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
              id: "manager-1", role, email: "manager@example.test",
              first_name: "Manager", last_name: "Test", phone: null,
              status: "active", created_at: "2026-01-01",
              updated_at: "2026-01-01", session_id: "session-1"
            };
          }
          if (/SELECT COUNT\(\*\) AS n|SELECT COALESCE\(/i.test(sql)) return { n: 4 };
          return null;
        },
        async all() {
          calls.push({ sql, values: this.values, op: "all" });
          if (sql.startsWith("PRAGMA table_info(")) {
            const table = sql.slice("PRAGMA table_info(".length, -1);
            let found = columns[table] || [];
            if (table === missingTenantColumn) found = found.filter(name => name !== "tenant_id");
            return { results: found.map(name => ({ name })) };
          }
          if (sql.includes("FROM organization_memberships m")) return { results: memberships };
          return { results: [] };
        },
        async run() {
          calls.push({ sql, values: this.values, op: "run" });
          if (allowWrites) return { success: true, meta: { changes: 1 } };
          throw new Error("Read-only tenant dashboard must not write");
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

function postRequest(path) {
  return new Request("https://api.example.test" + path, {
    method: "POST",
    headers: {
      cookie: "prochelia_session=valid-session-token",
      "content-type": "application/json",
      origin: "https://prochelia.pages.dev"
    },
    body: "{}"
  });
}

test("operations dashboard reads every metric with the active tenant predicate", async () => {
  const fx = fixture([membership("org-a")]);
  const response = await worker.fetch(request("/api/ops/dashboard?organization_id=org-a"), fx.env);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.scope.tenant_scoped, true);
  assert.equal(body.scope.organization_id, "org-a");
  for (const table of ["operational_cases","complaints","commercial_tasks","recruitment_tasks","notification_outbox","accounting_ledger"]) {
    const read = fx.calls.find(call => call.sql.includes("FROM " + table));
    assert.ok(read, "expected tenant read for " + table);
    assert.match(read.sql, /WHERE tenant_id=\?/);
    assert.deepEqual(read.values, ["org-a"]);
  }
  assert.equal(fx.calls.some(call => /CREATE TABLE|ALTER TABLE|INSERT INTO|UPDATE\s+/i.test(call.sql)), false);
});

test("journal reads every source with the active tenant predicate", async () => {
  const fx = fixture([membership("org-a")]);
  const response = await worker.fetch(request("/api/journal?organization_id=org-a"), fx.env);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.scope.tenant_scoped, true);
  assert.equal(body.scope.organization_id, "org-a");
  for (const table of ["copilot_log","activity_journal","commercial_tasks","recruitment_tasks","operational_cases"]) {
    const read = fx.calls.find(call => call.sql.includes("FROM " + table));
    assert.ok(read, "expected tenant read for " + table);
    assert.match(read.sql, /WHERE tenant_id=\?/);
    assert.deepEqual(read.values, ["org-a"]);
  }
  assert.equal(fx.calls.some(call => /CREATE TABLE|ALTER TABLE|INSERT INTO|UPDATE\s+/i.test(call.sql)), false);
});

test("operations dashboard fails closed when any source table lacks tenant_id", async () => {
  const fx = fixture([membership("org-a")], { missingTenantColumn: "operational_cases" });
  const response = await worker.fetch(request("/api/ops/dashboard?organization_id=org-a"), fx.env);
  const body = await response.json();

  assert.equal(response.status, 503);
  assert.equal(body.error, "TENANT_SCOPE_SCHEMA_NOT_READY");
  assert.equal(body.read_enabled, false);
  assert.equal(fx.calls.some(call => call.sql.includes("FROM operational_cases") && !call.sql.startsWith("PRAGMA")), false);
});

test("journal fails closed when a source table lacks tenant_id", async () => {
  const fx = fixture([membership("org-a")], { missingTenantColumn: "copilot_log" });
  const response = await worker.fetch(request("/api/journal?organization_id=org-a"), fx.env);
  const body = await response.json();

  assert.equal(response.status, 503);
  assert.equal(body.error, "TENANT_SCOPE_SCHEMA_NOT_READY");
  assert.equal(body.read_enabled, false);
  assert.equal(fx.calls.some(call => call.sql.includes("FROM copilot_log") && !call.sql.startsWith("PRAGMA")), false);
});

test("global manager role without active organization membership is denied", async () => {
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

test("multiple active organizations require explicit selection before any operational read", async () => {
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

test("finance-only membership cannot read owner/manager operational endpoints", async () => {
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


test("case and complaint mutations fail closed before request-time DDL or unscoped writes", async () => {
  const cases = [
    ["/api/cases", "TENANT_SCOPED_CASE_CREATE_NOT_READY"],
    ["/api/cases/approve", "TENANT_SCOPED_CASE_APPROVAL_NOT_READY"],
    ["/api/complaints", "TENANT_SCOPED_COMPLAINT_CREATE_NOT_READY"]
  ];
  for (const [path, error] of cases) {
    const fx = fixture([membership("org-a")]);
    const response = await worker.fetch(postRequest(path), fx.env);
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.equal(body.error, error);
    assert.equal(body.read_enabled, false);
    assert.equal(body.write_enabled, false);
    assert.equal(fx.calls.length, 0);
  }
});

test("case and complaint mutations remain disabled regardless of global role until resource ownership is tenant-scoped", async () => {
  for (const path of ["/api/cases", "/api/cases/approve", "/api/complaints"]) {
    const fx = fixture([]);
    const response = await worker.fetch(postRequest(path), fx.env);
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.equal(body.read_enabled, false);
    assert.equal(body.write_enabled, false);
    assert.equal(fx.calls.length, 0);
  }
});


test("remaining global operational, finance, copilot and strategic routes fail closed before D1 work", async () => {
  const routes = [
    ["POST","/api/ops/case/execute","TENANT_SCOPED_CASE_EXECUTION_NOT_READY"],
    ["POST","/api/ops/outbox/process","TENANT_SCOPED_OUTBOX_PROCESSING_NOT_READY"],
    ["GET","/api/copilot/briefing","TENANT_SCOPED_COPILOT_BRIEFING_NOT_READY"],
    ["POST","/api/clients/score","TENANT_SCOPED_CLIENT_SCORE_NOT_READY"],
    ["POST","/api/loyalty/update","TENANT_SCOPED_LOYALTY_UPDATE_NOT_READY"],
    ["POST","/api/quality","TENANT_SCOPED_QUALITY_EVENT_NOT_READY"],
    ["GET","/api/capacity/dashboard","TENANT_SCOPED_CAPACITY_READ_NOT_READY"],
    ["POST","/api/finance/forecast","TENANT_SCOPED_FINANCE_FORECAST_NOT_READY"],
    ["GET","/api/system/audit","TENANT_SCOPED_SYSTEM_AUDIT_NOT_READY"],
    ["GET","/api/copilot/next-actions","TENANT_SCOPED_COPILOT_ACTIONS_NOT_READY"],
    ["POST","/api/jobs/process","TENANT_SCOPED_BACKGROUND_JOBS_NOT_READY"],
    ["POST","/api/copilot/commercial/prospect","TENANT_SCOPED_COMMERCIAL_PROSPECT_NOT_READY"],
    ["POST","/api/copilot/commercial/prospect-sheet","TENANT_SCOPED_COMMERCIAL_SHEET_NOT_READY"],
    ["POST","/api/copilot/commercial/playbook","TENANT_SCOPED_COMMERCIAL_PLAYBOOK_NOT_READY"],
    ["POST","/api/copilot/recruitment/candidate","TENANT_SCOPED_RECRUITMENT_CANDIDATE_NOT_READY"],
    ["POST","/api/copilot/recruitment/sheet","TENANT_SCOPED_RECRUITMENT_SHEET_NOT_READY"],
    ["GET","/api/copilot/growth-dashboard","TENANT_SCOPED_GROWTH_DASHBOARD_NOT_READY"],
    ["POST","/api/strategic/promotions/recommend","TENANT_SCOPED_PROMOTION_RECOMMENDATION_NOT_READY"],
    ["GET","/api/strategic/promotions","TENANT_SCOPED_PROMOTIONS_NOT_READY"],
    ["POST","/api/strategic/promotions","TENANT_SCOPED_PROMOTIONS_NOT_READY"],
    ["POST","/api/strategic/promotions/activate","TENANT_SCOPED_PROMOTION_ACTIVATION_NOT_READY"],
    ["GET","/api/strategic/dashboard","TENANT_SCOPED_STRATEGIC_DASHBOARD_NOT_READY"]
  ];
  for (const [method,path,error] of routes) {
    const fx = fixture([membership("org-a")]);
    const req = method === "GET" ? request(path) : postRequest(path);
    const response = await worker.fetch(req, fx.env);
    const body = await response.json();
    assert.equal(response.status, 503, method + " " + path);
    assert.equal(body.error, error);
    assert.equal(body.read_enabled, false);
    assert.equal(body.write_enabled, false);
    assert.equal(fx.calls.length, 0);
  }
});

test("payment dispute routes remain fail-closed until tenant ownership and membership are enforced", async () => {
  for (const path of ["/api/payments/mission/create", "/api/payments/dispute", "/api/payments/dispute/resolve"]) {
    const fx = fixture([]);
    const response = await worker.fetch(postRequest(path), fx.env);
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.equal(body.error, path.endsWith("/resolve")
      ? "TENANT_SCOPED_PAYMENT_DISPUTE_RESOLUTION_NOT_READY"
      : path.endsWith("/create")
        ? "TENANT_SCOPED_PAYMENT_CREATION_NOT_READY"
        : "TENANT_SCOPED_PAYMENT_DISPUTE_NOT_READY");
    assert.equal(body.read_enabled, false);
    assert.equal(body.write_enabled, false);
    assert.equal(fx.calls.length, 0);
  }
});


test("personal finance roles are read-only and cannot create organization finance entries or cases", async () => {
  for (const role of ["client", "client_social", "intervenant"]) {
    for (const path of ["/api/finance/entry", "/api/finance/problem"]) {
      const fx = fixture([], { role, allowWrites: true });
      const response = await worker.fetch(postRequest(path), fx.env);
      const body = await response.json();

      assert.equal(response.status, 403, role + " " + path);
      assert.equal(body.error, "ORGANIZATION_FINANCE_ROLE_REQUIRED");
      assert.equal(body.write_enabled, false);
      assert.equal(fx.calls.some(call =>
        /INSERT\s+INTO\s+(finance_workspace_entries|finance_resolution_cases|activity_journal)/i.test(call.sql)
      ), false, "personal role must be rejected before any financial write");
    }
  }
});

test("organization finance membership is the only authority for finance workspace mutations", async () => {
  for (const membershipRole of ["OWNER", "MANAGER", "FINANCE"]) {
    const fx = fixture([membership("org-a", membershipRole)], { allowWrites: true });
    const response = await worker.fetch(postRequest("/api/finance/entry"), fx.env);
    // The test request intentionally has no valid amount/type; reaching validation
    // proves the organization writer guard passed before any database mutation.
    assert.equal(response.status, 400, membershipRole);
    assert.equal((await response.json()).error, "INVALID_FINANCE_ENTRY");
    assert.equal(fx.calls.some(call => /INSERT\s+INTO\s+(finance_workspace_entries|finance_resolution_cases|activity_journal)/i.test(call.sql)), false);
  }
});

test("finance dashboard, exports and mutations stay fail-closed until authenticated Worker/D1 tenant A/B acceptance", async () => {
  const routes = [
    ["GET", "/api/finance/dashboard", "TENANT_SCOPED_FINANCE_DASHBOARD_NOT_READY"],
    ["GET", "/api/finance/export", "TENANT_SCOPED_FINANCE_EXPORT_NOT_READY"],
    ["POST", "/api/finance/entry", "TENANT_SCOPED_FINANCE_ENTRY_NOT_READY"],
    ["POST", "/api/finance/problem", "TENANT_SCOPED_FINANCE_CASE_CREATE_NOT_READY"],
    ["POST", "/api/finance/problem/resolve", "TENANT_SCOPED_FINANCE_CASE_RESOLVE_NOT_READY"]
  ];
  for (const [method, path, error] of routes) {
    const fx = fixture([membership("org-a", "OWNER")], { allowWrites: true });
    const req = method === "GET" ? request(path) : postRequest(path);
    const response = await worker.fetch(req, fx.env);
    const body = await response.json();
    assert.equal(response.status, 503, method + " " + path);
    assert.equal(body.error, error);
    assert.equal(body.read_enabled, false);
    assert.equal(body.write_enabled, false);
    assert.equal(fx.calls.length, 0, "finance route must be blocked before any D1 query or write");
  }
});
