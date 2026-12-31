import test from "node:test";
import assert from "node:assert/strict";
import { directoryList } from "../src/index.js";

function fixture({ kind = "clients", tenantRole = "MANAGER", tenantId = "tenant-a", missingTenantColumn = false, multiTenant = false } = {}) {
  const calls = [];
  const auth = {
    user: { id: "manager-user", role: "gerante" },
    session_id: "session-1",
    session_active_tenant_id: multiTenant ? null : tenantId
  };
  const tenantRow = {
    tenant_id: tenantId,
    tenant_slug: "tenant-a",
    tenant_name: "Tenant A",
    membership_id: "membership-1",
    membership_role: tenantRole
  };
  const DB = {
    prepare(sql) {
      const statement = {
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          calls.push({ sql, values: this.values, method: "first" });
          if (sql.includes("FROM sessions s")) return tenantRow;
          return null;
        },
        async all() {
          calls.push({ sql, values: this.values, method: "all" });
          if (sql.startsWith("PRAGMA table_info(")) {
            const columns = ["id", "user_id", "created_at"];
            if (!missingTenantColumn) columns.push("tenant_id");
            return { results: columns.map(name => ({ name })) };
          }
          if (sql.includes("FROM sessions s")) {
            return { success: true, results: multiTenant ? [
              tenantRow,
              { ...tenantRow, tenant_id: "tenant-b", tenant_slug: "tenant-b" }
            ] : [tenantRow] };
          }
          if (sql.includes("FROM clients c") || sql.includes("FROM intervenants i")) {
            return { results: [{ id: "resource-a", tenant_id: tenantId }] };
          }
          return { results: [] };
        }
      };
      return statement;
    }
  };
  return { DB, auth, calls };
}

for (const kind of ["clients", "intervenants"]) {
  test(kind + " directory is scoped to the authenticated active tenant", async () => {
    const fx = fixture({ kind });
    const response = await directoryList(
      new Request("https://api.example.test/api/" + kind),
      { DB: fx.DB },
      kind,
      async () => fx.auth
    );
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.deepEqual(body.scope, { tenant_scoped: true, tenant_id: "tenant-a" });
    assert.deepEqual(body.items.map(row => row.id), ["resource-a"]);
    const query = fx.calls.find(call => call.sql.includes(kind === "clients" ? "FROM clients c" : "FROM intervenants i"));
    assert.ok(query);
    assert.match(query.sql, /WHERE [ci]\.tenant_id = \?/);
    assert.deepEqual(query.values, ["tenant-a", 101, 0]);
  });

  test(kind + " directory fails closed when tenant_id schema is unavailable", async () => {
    const fx = fixture({ kind, missingTenantColumn: true });
    const response = await directoryList(
      new Request("https://api.example.test/api/" + kind),
      { DB: fx.DB },
      kind,
      async () => fx.auth
    );
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "DIRECTORY_TENANT_SCHEMA_NOT_READY");
    assert.equal(fx.calls.some(call => call.sql.includes("FROM clients c") || call.sql.includes("FROM intervenants i")), false);
  });
}

test("directory requires an active tenant selection when a manager belongs to multiple tenants", async () => {
  const fx = fixture({ multiTenant: true });
  const response = await directoryList(
    new Request("https://api.example.test/api/clients"),
    { DB: fx.DB },
    "clients",
    async () => fx.auth
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "TENANT_SELECTION_REQUIRED");
  assert.equal(fx.calls.some(call => call.sql.includes("FROM clients c")), false);
});

test("directory requires an authorized tenant manager role", async () => {
  const fx = fixture({ tenantRole: "MEMBER" });
  const response = await directoryList(
    new Request("https://api.example.test/api/clients"),
    { DB: fx.DB },
    "clients",
    async () => fx.auth
  );
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "TENANT_PERMISSION_REQUIRED");
  assert.equal(fx.calls.some(call => call.sql.includes("FROM clients c")), false);
});

test("directory rejects missing sessions and unsupported resource kinds", async () => {
  const fx = fixture();
  const missing = await directoryList(
    new Request("https://api.example.test/api/clients"),
    { DB: fx.DB },
    "clients",
    async () => null
  );
  assert.equal(missing.status, 401);

  const invalid = await directoryList(
    new Request("https://api.example.test/api/payments"),
    { DB: fx.DB },
    "payments",
    async () => fx.auth
  );
  assert.equal(invalid.status, 400);
  assert.equal((await invalid.json()).error, "INVALID_DIRECTORY_KIND");
});
