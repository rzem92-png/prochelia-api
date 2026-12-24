import test from "node:test";
import assert from "node:assert/strict";
import { handleV7Route } from "../src/v7-routes.js";
import worker, { directoryList } from "../src/index.js";

const post = (path, body) => new Request("https://example.test" + path, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body ?? {})
});

test("permission route rejects unauthenticated caller", async () => {
  const response = await handleV7Route(
    post("/api/v7/check/permissions", { role: "gerante", permissions: { anything: true } }),
    {},
    "/api/v7/check/permissions",
    null
  );
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "UNAUTHENTICATED");
});

test("permission route ignores caller-supplied role and permission map", async () => {
  const response = await handleV7Route(
    post("/api/v7/check/permissions", { role: "gerante", permissions: { delete_users: true } }),
    {},
    "/api/v7/check/permissions",
    { user: { id: "client-1", role: "client" } }
  );
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "FORBIDDEN");
});

test("permission route uses manager role from authenticated session", async () => {
  const response = await handleV7Route(
    post("/api/v7/check/permissions", { role: "client", permissions: { delete_users: false }, permission: "delete_users" }),
    {},
    "/api/v7/check/permissions",
    { user: { id: "manager-1", role: "gerante" } }
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.role, "gerante");
});

test("audit route rejects unauthenticated caller", async () => {
  const response = await handleV7Route(
    post("/api/v7/security/audit", { action: "TEST", actorId: "forged", actorRole: "gerante" }),
    {},
    "/api/v7/security/audit",
    null
  );
  assert.equal(response.status, 401);
});

test("audit route rejects non-manager session", async () => {
  const response = await handleV7Route(
    post("/api/v7/security/audit", { action: "TEST", actorId: "forged", actorRole: "gerante" }),
    {},
    "/api/v7/security/audit",
    { user: { id: "client-1", role: "client" } }
  );
  assert.equal(response.status, 403);
});

test("audit actor is taken from authenticated session, not request body", async () => {
  const response = await handleV7Route(
    post("/api/v7/security/audit", { action: "TEST_ACTION", actorId: "forged", actorRole: "admin" }),
    {},
    "/api/v7/security/audit",
    { user: { id: "manager-real", role: "gerante" } }
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.audit.actorId, "manager-real");
  assert.equal(body.audit.actorRole, "gerante");
});


const directoryColumns = {
  clients: ["id","user_id","tenant_id","address","city","postal_code","created_at","updated_at"],
  intervenants: ["id","user_id","tenant_id","professional_status","description","service_area","hourly_rate","validation_status","created_at","updated_at"],
  organization_resource_links: ["organization_id","resource_type","resource_id","status"],
  users: ["id","first_name","last_name","email","phone","status"]
};

function directoryFixture(rows = [], membershipRole = "OWNER") {
  const calls = [];
  const membership = {
    organization_id: "org-a",
    organization_status: "active",
    membership_role: membershipRole,
    membership_status: "active"
  };
  const DB = {
    prepare(sql) {
      const q = { sql, values: [], bind(...values) { this.values = values; return this; },
        async all() {
          calls.push({ sql, values: this.values });
          if (sql.startsWith("PRAGMA table_info(")) {
            const table = sql.slice("PRAGMA table_info(".length, -1);
            return { results: (directoryColumns[table] || []).map(name => ({ name })) };
          }
          if (sql.includes("FROM organization_memberships m")) {
            return { results: (membership.membership_role === "OWNER" || membership.membership_role === "MANAGER") && !(this.values.length > 1 && this.values[1] !== "org-a") ? [membership] : [] };
          }
          if (sql.includes("FROM organization_resource_links l")) return { results: rows };
          return { results: [] };
        }
      };
      return q;
    }
  };
  return { env: { DB }, calls };
}

test("directory listing rejects anonymous and non-manager callers before resource reads", async () => {
  const fx = directoryFixture([], "PROVIDER");
  const unauth = await directoryList(new Request("https://example.test/api/clients"), fx.env, "clients", async () => null);
  assert.equal(unauth.status, 401);
  assert.equal(fx.calls.length, 0);

  const denied = await directoryList(
    new Request("https://example.test/api/clients?organization_id=org-a"),
    fx.env,
    "clients",
    async () => ({ user: { id: "client-1", role: "client" } })
  );
  assert.equal(denied.status, 403);
  assert.equal(fx.calls.some(call => call.sql.includes("FROM organization_resource_links l")), false);
});

test("directory listing validates offsets and returns a bounded tenant pagination contract", async () => {
  const rows = Array.from({ length: 101 }, (_, i) => ({ id: "client-" + i }));
  const fx = directoryFixture(rows);
  const resolveSession = async () => ({ user: { id: "manager", role: "gerante" } });

  const invalid = await directoryList(
    new Request("https://example.test/api/clients?organization_id=org-a&offset=not-a-number"),
    fx.env, "clients", resolveSession
  );
  assert.equal(invalid.status, 400);

  const response = await directoryList(
    new Request("https://example.test/api/clients?organization_id=org-a"),
    fx.env, "clients", resolveSession
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.items.length, 100);
  assert.equal(body.has_more, true);
  assert.equal(body.next_offset, 100);
  assert.deepEqual(fx.calls.filter(call => call.sql.includes("FROM organization_resource_links l")).at(-1).values, ["org-a", "client", 101, 0]);

  const large = await directoryList(
    new Request("https://example.test/api/clients?organization_id=org-a&offset=50001"),
    fx.env, "clients", resolveSession
  );
  assert.equal(large.status, 200);
  assert.deepEqual(fx.calls.filter(call => call.sql.includes("FROM organization_resource_links l")).at(-1).values, ["org-a", "client", 101, 50001]);
});

test("intervenant directory returns the deterministic tenant-scoped final-page contract", async () => {
  const fx = directoryFixture([{ id: "provider-1" }]);
  const response = await directoryList(
    new Request("https://example.test/api/intervenants?organization_id=org-a"),
    fx.env,
    "intervenants",
    async () => ({ user: { id: "manager", role: "gerante" } })
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.items[0].id, "provider-1");
  assert.equal(body.has_more, false);
  assert.equal(body.next_offset, null);
  const query = fx.calls.find(call => call.sql.includes("FROM organization_resource_links l")).sql;
  assert.match(query, /JOIN intervenants i/);
  assert.match(query, /i\.tenant_id = l\.organization_id/);
});


test("malformed session cookies are treated as unauthenticated without querying D1", async () => {
  const env = { DB: { prepare() { throw new Error("invalid cookies must not query D1"); } } };
  for (const value of ["%ZZ", "%E0%A4%A"]) {
    const response = await worker.fetch(new Request("https://api.example.test/api/auth/me", {
      headers: { cookie: "theme=light; prochelia_session=" + value }
    }), env);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error, "UNAUTHENTICATED");
  }
});
