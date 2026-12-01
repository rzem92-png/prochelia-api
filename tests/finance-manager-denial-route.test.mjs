import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const ALLOWED_ORIGIN = "https://56b01f85.prochelia.pages.dev";
const MANAGER_ROLES = ["FINANCE", "GERANTE", "ADMIN", "SUPPORT", "OWNER", "MANAGER"];

function deniedDb(role) {
  const statements = [];
  return {
    statements,
    prepare(sql) {
      const call = { sql, params: [] };
      statements.push(call);
      return {
        bind(...params) { call.params = params; return this; },
        async first() {
          if (sql.includes("FROM sessions s")) {
            return {
              id: "manager-user", role, email: "manager@example.test",
              first_name: "Manager", last_name: "Test", phone: null,
              status: "active", created_at: null, updated_at: null, session_id: "manager-session"
            };
          }
          if (sql.includes("FROM security_rate_limits")) return null;
          throw new Error("UNEXPECTED_FINANCE_QUERY");
        },
        async all() { throw new Error("UNEXPECTED_FINANCE_READ"); },
        async run() { return { success: true, meta: { changes: 1 } }; }
      };
    }
  };
}

function scopedDb(role, userId) {
  const statements = [];
  const requiredTables = new Set([
    "payment_transactions", "payout_requests", "finance_workspace_entries",
    "finance_export_log", "finance_resolution_cases"
  ]);
  return {
    statements,
    prepare(sql) {
      const call = { sql, params: [] };
      statements.push(call);
      return {
        bind(...params) { call.params = params; return this; },
        async first() {
          if (sql.includes("FROM sessions s")) {
            return {
              id: userId, role, email: "user@example.test",
              first_name: "Scoped", last_name: "User", phone: null,
              status: "active", created_at: null, updated_at: null, session_id: "scoped-session"
            };
          }
          if (/FROM sqlite_master/.test(sql)) {
            const table = call.params[0];
            return requiredTables.has(table) ? { name: table } : null;
          }
          throw new Error("UNEXPECTED_FIRST_QUERY");
        },
        async all() { return { success: true, results: [] }; },
        async run() { throw new Error("UNEXPECTED_WRITE"); }
      };
    }
  };
}

function request(method, path, body) {
  return new Request("https://api.example.test" + path, {
    method,
    headers: {
      cookie: "prochelia_session=finance-test-token",
      origin: ALLOWED_ORIGIN,
      ...(body === undefined ? {} : { "content-type": "application/json" })
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

const managerRoutes = [
  ["GET", "/api/finance/dashboard"],
  ["GET", "/api/finance/export"]
];

test("privileged roles are denied across finance workspace routes before schema/data access", async () => {
  for (const role of MANAGER_ROLES) {
    for (const [method, path, body] of managerRoutes) {
      const db = deniedDb(role);
      const response = await worker.fetch(request(method, path, body), { DB: db });
      const payload = await response.json();
      assert.equal(response.status, 403, `${role} ${method} ${path} got ${response.status}: ${JSON.stringify(payload)}`);
      assert.equal(payload.error, "FORBIDDEN", `${role} ${method} ${path}`);
      const sql = db.statements.map(call => call.sql);
      assert.ok(sql.some(statement => statement.includes("FROM sessions s")), "session authentication must execute");
      assert.equal(sql.some(statement => /sqlite_master|payment_transactions|finance_workspace_entries|payout_requests|finance_resolution_cases/i.test(statement)), false,
        "privileged role must not query finance schema readiness or finance data");
      assert.equal(sql.some(statement => /INSERT INTO security_rate_limits/i.test(statement)), false,
        "read-only finance endpoints must not mutate rate-limit or finance data");
    }
  }
});

test("personal finance roles only query payments and ledger/payouts by their own user ID", async () => {
  const personalRoles = ["CLIENT", "CLIENT_SOCIAL", "SOCIETE", "COMPANY", "INTERVENANT"];
  for (const role of personalRoles) {
    const userId = `user-${role.toLowerCase()}`;
    const db = scopedDb(role, userId);
    const response = await worker.fetch(request("GET", "/api/finance/dashboard"), { DB: db });
    assert.equal(response.status, 200, role);
    const queries = db.statements.filter(call => call.sql.includes("FROM payment_transactions") ||
      call.sql.includes("FROM finance_workspace_entries") || call.sql.includes("FROM payout_requests"));
    assert.equal(queries.length, 3, role);
    const payments = queries.find(call => call.sql.includes("FROM payment_transactions"));
    const expectedColumn = role === "INTERVENANT" ? "intervenant_id" : "client_id";
    assert.ok(payments.sql.includes(`WHERE ${expectedColumn}=?`), `${role} payment scope`);
    assert.deepEqual(payments.params, [userId], `${role} payment identity`);
    for (const source of ["finance_workspace_entries", "payout_requests"]) {
      const query = queries.find(call => call.sql.includes(`FROM ${source}`));
      assert.match(query.sql, /WHERE user_id=\?/);
      assert.deepEqual(query.params, [userId], `${role} ${source} identity`);
    }
  }
});


import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

test("every finance POST route is explicitly mapped to an authenticated handler", () => {
  const start = source.indexOf("async function handleFinanceWorkspace");
  const end = source.indexOf("\n/* ==================== FIN", start);
  assert.ok(start >= 0 && end > start, "finance router source must be present");
  const router = source.slice(start, end);
  const routes = [...router.matchAll(/u\.pathname==='([^']+)'&&request\.method==='POST'\)return (\w+)\(request,env\);/g)]
    .map(match => [match[1], match[2]])
    .sort((a, b) => a[0].localeCompare(b[0]));
  assert.deepEqual(routes, [
    ["/api/finance/entry", "financeEntryCreate"],
    ["/api/finance/problem", "financeProblemCreate"],
    ["/api/finance/problem/resolve", "financeProblemResolve"]
  ].sort((a, b) => a[0].localeCompare(b[0])), "unexpected or unreviewed finance POST route");
});

test("finance POST handlers authorize before parsing body or touching finance data", () => {
  for (const name of ["financeEntryCreate", "financeProblemCreate", "financeProblemResolve"]) {
    const start = source.indexOf(`async function ${name}(`);
    assert.ok(start >= 0, `${name} must exist`);
    const next = source.indexOf("\nasync function ", start + 1);
    const block = source.slice(start, next < 0 ? source.length : next);
    const auth = block.indexOf("financeAuth(request,env)");
    assert.ok(auth >= 0, `${name} must call financeAuth`);
    const body = block.indexOf("readJson(request)");
    const query = block.indexOf("env.DB.prepare(");
    const journal = block.indexOf("journal(env,");
    for (const sideEffect of [body, query, journal].filter(index => index >= 0)) {
      assert.ok(auth < sideEffect, `${name} must authorize before parsing or side effects`);
    }
    assert.match(block, /if\(a\.response\)return a\.response;/, `${name} must return denial immediately`);
  }
});
