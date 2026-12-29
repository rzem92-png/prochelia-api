import test from "node:test";
import assert from "node:assert/strict";
import { directoryList } from "../src/index.js";

const user = { id: "user-a" };

function makeDb({ memberships = [{ organization_id: "org-a", membership_role: "OWNER" }], missingTenantColumn = false, resources = [] } = {}) {
  const calls = [];
  const columns = {
    clients: ["id", "user_id", "tenant_id", "city", "created_at"],
    intervenants: ["id", "user_id", "tenant_id", "professional_status", "service_area", "validation_status", "created_at"],
    organization_resource_links: ["organization_id", "resource_type", "resource_id", "status"],
    users: ["id", "first_name", "last_name", "email", "status"]
  };
  if (missingTenantColumn) columns.clients = columns.clients.filter(column => column !== "tenant_id");
  return {
    calls,
    prepare(sql) {
      const execute = async (values = []) => {
        calls.push({ sql, values });
        const tableInfo = sql.match(/^PRAGMA table_info\(([^)]+)\)$/);
        if (tableInfo) return { results: (columns[tableInfo[1]] || []).map(name => ({ name })) };
        if (sql.includes("FROM organization_memberships")) return { results: memberships };
        if (sql.includes("FROM organization_resource_links l")) {
          const [organizationId, resourceType, limit, offset] = values;
          const filtered = resources.filter(row => row.organization_id === organizationId && row.resource_type === resourceType && row.status === "active");
          return { results: filtered.slice(offset, offset + limit).map(row => row.item) };
        }
        throw new Error("Unexpected directory query: " + sql);
      };
      return {
        all: () => execute(),
        bind(...values) { return { all: () => execute(values) }; }
      };
    }
  };
}
function req(path) { return new Request("https://api.example.test" + path); }
const authenticated = async () => ({ user });

test("client directory returns only the selected active organization's linked resources", async () => {
  const db = makeDb({ resources: [
    { organization_id: "org-a", resource_type: "client", status: "active", item: { id: "client-a", city: "Paris", email: "a@example.test" } },
    { organization_id: "org-b", resource_type: "client", status: "active", item: { id: "client-b", city: "Lyon", email: "b@example.test" } },
    { organization_id: "org-a", resource_type: "client", status: "revoked", item: { id: "client-old", city: "Nice", email: "old@example.test" } }
  ] });
  const response = await directoryList(req("/api/clients"), { DB: db }, "clients", authenticated);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.items.map(item => item.id), ["client-a"]);
  assert.deepEqual(body.scope, { tenant_scoped: true, organization_id: "org-a" });
  assert.equal(body.pagination.has_more, false);
  const query = db.calls.find(call => call.sql.includes("FROM organization_resource_links l"));
  assert.deepEqual(query.values, ["org-a", "client", 101, 0]);
  assert.match(query.sql, /c\.tenant_id = l\.organization_id/);
  assert.match(query.sql, /c\.tenant_id = l\.organization_id OR c\.tenant_id IS NULL/);
});

test("intervenant directory applies the same organization boundary and minimal projection", async () => {
  const db = makeDb({ resources: [
    { organization_id: "org-a", resource_type: "intervenant", status: "active", item: { id: "provider-a", professional_status: "verified" } },
    { organization_id: "org-b", resource_type: "intervenant", status: "active", item: { id: "provider-b", professional_status: "verified" } }
  ] });
  const response = await directoryList(req("/api/intervenants"), { DB: db }, "intervenants", authenticated);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.items.map(item => item.id), ["provider-a"]);
  const query = db.calls.find(call => call.sql.includes("FROM organization_resource_links l"));
  assert.deepEqual(query.values, ["org-a", "intervenant", 101, 0]);
  assert.match(query.sql, /i\.tenant_id = l\.organization_id/);
  assert.match(query.sql, /i\.tenant_id = l\.organization_id OR i\.tenant_id IS NULL/);
  assert.doesNotMatch(query.sql, /i\.description|i\.hourly_rate|u\.phone/);
});

test("directory denies unauthenticated requests before touching D1", async () => {
  let touched = false;
  const response = await directoryList(req("/api/clients"), { DB: { prepare() { touched = true; throw new Error("must not query"); } } }, "clients", async () => null);
  assert.equal(response.status, 401);
  assert.equal(touched, false);
});

test("directory requires exactly one active OWNER or MANAGER organization", async () => {
  for (const memberships of [[], [
    { organization_id: "org-a", membership_role: "OWNER" },
    { organization_id: "org-b", membership_role: "MANAGER" }
  ]]) {
    const db = makeDb({ memberships });
    const response = await directoryList(req("/api/clients"), { DB: db }, "clients", authenticated);
    assert.equal(response.status, memberships.length ? 409 : 403);
    assert.equal(db.calls.some(call => call.sql.includes("FROM organization_resource_links l")), false);
  }
});

test("directory fails closed when tenant schema is incomplete", async () => {
  const db = makeDb({ missingTenantColumn: true });
  const response = await directoryList(req("/api/clients"), { DB: db }, "clients", authenticated);
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.read_enabled, false);
  assert.equal(db.calls.some(call => call.sql.includes("FROM organization_resource_links l")), false);
});

test("directory pagination is bounded and returns a stable next offset", async () => {
  const resources = Array.from({ length: 102 }, (_, i) => ({
    organization_id: "org-a", resource_type: "client", status: "active", item: { id: "client-" + i, city: "Paris" }
  }));
  const firstDb = makeDb({ resources });
  const firstResponse = await directoryList(req("/api/clients"), { DB: firstDb }, "clients", authenticated);
  const firstPage = await firstResponse.json();
  assert.equal(firstResponse.status, 200);
  assert.equal(firstPage.items.length, 100);
  assert.equal(firstPage.pagination.has_more, true);
  assert.equal(firstPage.pagination.next_offset, 100);
  const firstQuery = firstDb.calls.find(call => call.sql.includes("FROM organization_resource_links l"));
  assert.deepEqual(firstQuery.values, ["org-a", "client", 101, 0]);

  const lastDb = makeDb({ resources });
  const lastResponse = await directoryList(req("/api/clients?offset=100"), { DB: lastDb }, "clients", authenticated);
  const lastPage = await lastResponse.json();
  assert.equal(lastResponse.status, 200);
  assert.equal(lastPage.items.length, 2);
  assert.equal(lastPage.pagination.returned, 2);
  assert.equal(lastPage.pagination.has_more, false);
  assert.equal(lastPage.pagination.next_offset, null);
  const lastQuery = lastDb.calls.find(call => call.sql.includes("FROM organization_resource_links l"));
  assert.deepEqual(lastQuery.values, ["org-a", "client", 101, 100]);
});

test("directory rejects malformed offsets without issuing resource queries", async () => {
  const db = makeDb();
  const response = await directoryList(req("/api/clients?offset=-1"), { DB: db }, "clients", authenticated);
  assert.equal(response.status, 400);
  assert.equal(db.calls.some(call => call.sql.includes("FROM organization_resource_links l")), false);
});
