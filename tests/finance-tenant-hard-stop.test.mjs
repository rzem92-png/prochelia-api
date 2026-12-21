import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function fixture(role) {
  const calls = [];
  const DB = {
    prepare(sql) {
      const statement = {
        sql,
        bind(...values) { this.values = values; return this; },
        async first() {
          calls.push({ sql, operation: "first" });
          if (sql.includes("FROM sessions s")) {
            return {
              id: "finance-user-1",
              role,
              email: "finance-user@example.test",
              first_name: "Finance",
              last_name: "User",
              phone: null,
              status: "active",
              created_at: "2026-01-01 00:00:00",
              updated_at: "2026-01-01 00:00:00",
              session_id: "session-1"
            };
          }
          return null;
        },
        async all() {
          calls.push({ sql, values: this.values || [], operation: "all" });
          return { results: [] };
        },
        async run() {
          calls.push({ sql, operation: "run" });
          return { success: true, meta: { changes: 1 } };
        }
      };
      return statement;
    }
  };
  return { env: { DB }, calls };
}

function request(path, method = "GET", body) {
  return new Request("https://api.example.test" + path, {
    method,
    headers: {
      cookie: "prochelia_session=valid-session-token",
      ...(body === undefined ? {} : { "content-type": "application/json" })
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
}

test("manager and company finance roles fail closed until trusted tenant context exists", async () => {
  // Cover both reads and writes. Mutations pass through the persistent
  // production rate limiter first, then must fail before finance schema/data access.
  const routes = [
    ["/api/finance/dashboard", "GET"],
    ["/api/finance/export", "GET"],
    ["/api/finance/entry", "POST", { entry_type: "expense", amount_cents: 1000 }],
    ["/api/finance/problem", "POST", { description: "test-only" }],
    ["/api/finance/problem/resolve", "POST", { case_id: "case-test", approve: true }]
  ];

  for (const role of ["GERANTE", "ADMIN", "FINANCE", "SOCIETE", "COMPANY"]) {
    for (const [path, method, body] of routes) {
      const fx = fixture(role);
      const req = request(path, method, body);
      const response = await worker.fetch(req, fx.env);
      const responseBody = await response.json();
      assert.equal(response.status, 503, role + " " + path + " body=" + JSON.stringify(responseBody));
      assert.equal(responseBody.error, "TENANT_CONTEXT_REQUIRED");
      // Session auth must occur, but finance schema/data must remain untouched.
      assert.ok(fx.calls.some(call => call.operation === "first" && /FROM sessions s/.test(call.sql)));
      assert.equal(fx.calls.some(call =>
        /finance_workspace_entries|finance_resolution_cases|payment_transactions|accounting_ledger|finance_export_log|finance_forecasts/.test(call.sql)
      ), false);
      if (method === "POST") {
        assert.ok(fx.calls.some(call => /security_rate_limits/.test(call.sql)),
          "mutating routes must still pass through the persistent rate limiter");
      }
    }
  }
});

test("non-manager client finance access remains user-scoped", async () => {
  const fx = fixture("CLIENT");
  const response = await worker.fetch(request("/api/finance/dashboard"), fx.env);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  const paymentRead = fx.calls.find(call => call.operation === "all" && call.sql.includes("FROM payment_transactions"));
  assert.ok(paymentRead);
  assert.match(paymentRead.sql, /WHERE client_id=\?/);
  assert.deepEqual(paymentRead.values, ["finance-user-1"]);
});

test("legacy global finance summary fails closed before schema or aggregate reads", async () => {
  const fx = fixture("gerante");
  const response = await worker.fetch(request("/api/finance/summary"), fx.env);
  const body = await response.json();

  assert.equal(response.status, 503);
  assert.equal(body.error, "TENANT_CONTEXT_REQUIRED");
  // The trusted role/session check is the only database operation.
  assert.equal(fx.calls.length, 1);
  assert.equal(fx.calls[0].operation, "first");
  assert.match(fx.calls[0].sql, /FROM sessions s/);
});

test("legacy global finance forecast fails closed after rate-limit and before finance writes", async () => {
  const fx = fixture("gerante");
  const response = await worker.fetch(request("/api/finance/forecast", "POST", {}), fx.env);
  const body = await response.json();

  assert.equal(response.status, 503);
  assert.equal(body.error, "TENANT_CONTEXT_REQUIRED");
  assert.equal(fx.calls.some(call => /INSERT INTO finance_forecasts|UPDATE finance_forecasts|FROM payment_transactions|FROM accounting_ledger/.test(call.sql)), false);
});
