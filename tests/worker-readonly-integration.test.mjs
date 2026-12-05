import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function instrumentedD1() {
  const calls = [];
  const DB = {
    calls,
    prepare(sql) {
      calls.push({ operation: "prepare", sql });
      const statement = {
        bind(...values) {
          calls.push({ operation: "bind", sql, values });
          return statement;
        },
        async first() {
          calls.push({ operation: "first", sql });
          return null;
        },
        async all() {
          calls.push({ operation: "all", sql });
          return { results: [] };
        },
        async run() {
          calls.push({ operation: "run", sql });
          return { success: true, meta: { changes: 0 } };
        }
      };
      return statement;
    },
    async batch(statements) {
      calls.push({ operation: "batch", statements: statements.length });
      return [];
    },
    async exec(sql) {
      calls.push({ operation: "exec", sql });
      return { count: 0 };
    }
  };
  return DB;
}

const readRoutes = [
  "/api/copilot/briefing",
  "/api/system/audit",
  "/api/capacity/dashboard",
  "/api/ops/dashboard",
  "/api/journal",
  "/api/metiers",
  "/api/finance/summary",
  "/api/consolidated/info"
];

async function invoke(path, method, DB) {
  return worker.fetch(new Request("https://worker.test" + path, { method }), { DB });
}

function assertNoDatabaseWrites(DB, label) {
  const writes = DB.calls.filter(call =>
    ["run", "batch", "exec"].includes(call.operation)
  );
  assert.deepEqual(writes, [], label + " must not execute DDL/DML through D1");
  const executedSql = DB.calls.filter(call =>
    ["first", "all"].includes(call.operation)
  );
  for (const call of executedSql) {
    assert.match(
      call.sql.trim(),
      /^(SELECT|WITH|EXPLAIN|PRAGMA)\b/i,
      label + " may only execute read statements"
    );
  }
}

test("Worker GET read routes never invoke D1 write methods", async () => {
  for (const path of readRoutes) {
    const DB = instrumentedD1();
    const response = await invoke(path, "GET", DB);
    assert.ok(response.status >= 200 && response.status < 600);
    assertNoDatabaseWrites(DB, "GET " + path);
  }
});

test("Worker HEAD and OPTIONS requests never invoke D1 write methods", async () => {
  for (const path of readRoutes) {
    for (const method of ["HEAD", "OPTIONS"]) {
      const DB = instrumentedD1();
      await invoke(path, method, DB);
      assertNoDatabaseWrites(DB, method + " " + path);
    }
  }
});

test("consolidated info is a real Worker read and performs no D1 writes", async () => {
  const DB = instrumentedD1();
  const response = await invoke("/api/consolidated/info", "GET", DB);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.architecture, "UNIQUE_TRANSVERSAL_ENGINE");
  assertNoDatabaseWrites(DB, "GET /api/consolidated/info");
  assert.ok(DB.calls.some(call =>
    call.operation === "first" && /sqlite_master/i.test(call.sql)
  ), "the Worker should inspect optional settings using a read-only query");
});


const paymentRoutes = [
  "/api/payments/onboard",
  "/api/payments/status",
  "/api/payments/mission/create",
  "/api/payments/mission/finalize",
  "/api/payments/payout",
  "/api/payments/webhook",
  "/api/payments/dispute",
  "/api/payments/dispute/resolve"
];

test("all payment API routes fail closed before any D1 access", async () => {
  for (const path of paymentRoutes) {
    for (const method of ["GET", "POST"]) {
      const DB = instrumentedD1();
      const response = await invoke(path, method, DB);
      assert.equal(response.status, 503, method + " " + path);
      const body = await response.json();
      assert.equal(body.error, "PAYMENTS_DISABLED");
      assert.equal(body.write_enabled, false);
      assert.deepEqual(DB.calls, [], method + " " + path + " must not touch D1");
    }
  }
});


const tenantScopedWriteRoutes = [
  "/api/cases",
  "/api/cases/approve",
  "/api/ops/case/execute",
  "/api/ops/outbox/process",
  "/api/complaints",
  "/api/quality",
  "/api/loyalty/update",
  "/api/pricing/quote",
  "/api/clients/score",
  "/api/finance/forecast",
  "/api/metiers/suggest",
  "/api/strategic/promotions/recommend",
  "/api/strategic/promotions",
  "/api/strategic/promotions/activate",
  "/api/finance/entry",
  "/api/finance/problem",
  "/api/finance/problem/resolve",
  "/api/copilot/commercial/prospect",
  "/api/copilot/commercial/prospect-sheet",
  "/api/copilot/commercial/playbook",
  "/api/copilot/recruitment/candidate",
  "/api/copilot/recruitment/sheet",
  "/api/jobs/process",
  "/api/brand/clearance",
  "/api/support/cases",
  "/api/support/cases/resolve",
  "/api/settings/phase",
  "/api/system/backup/run"
];

test("tenant-scoped operational writes fail closed before any D1 access", async () => {
  for (const path of tenantScopedWriteRoutes) {
    const DB = instrumentedD1();
    const response = await invoke(path, "POST", DB);
    assert.equal(response.status, 503, "POST " + path);
    const body = await response.json();
    assert.equal(body.error, "TENANT_AUTHORIZATION_REQUIRED");
    assert.equal(body.write_enabled, false);
    assert.deepEqual(DB.calls, [], "POST " + path + " must not touch D1");
  }
});
