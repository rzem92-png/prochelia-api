import test from "node:test";
import assert from "node:assert/strict";
import { directoryList, listUserOrganizations, resolveDirectoryTenantContext } from "../src/index.js";

function fakeDb({ memberships = [], clients = [], intervenants = [], failMemberships = false } = {}) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        bind(...params) {
          return {
            async all() {
              calls.push({ sql, params });
              if (sql.includes("FROM organization_memberships")) {
                if (failMemberships) throw new Error("schema unavailable");
                return { results: memberships };
              }
              if (sql.includes("FROM clients")) return { results: clients };
              if (sql.includes("FROM intervenants")) return { results: intervenants };
              throw new Error("unexpected query");
            }
          };
        }
      };
    }
  };
}

const user = { id: "user-a", role: "gerante" };
const ownerA = {
  organization_id: "org-a",
  organization_status: "active",
  membership_role: "OWNER",
  membership_status: "active"
};

test("directory tenant resolver requires an active OWNER or MANAGER membership", async () => {
  const db = fakeDb({ memberships: [] });
  const result = await resolveDirectoryTenantContext(
    new Request("https://api.example/api/clients"),
    { DB: db },
    user
  );
  assert.equal(result.response.status, 403);
  assert.equal((await result.response.json()).error, "ACTIVE_ORGANIZATION_REQUIRED");
  assert.match(db.calls[0].sql, /m\.status = 'active'/);
  assert.match(db.calls[0].sql, /o\.status = 'active'/);
  assert.match(db.calls[0].sql, /m\.role IN \('OWNER','MANAGER'\)/);
});

test("directory tenant resolver fails closed when a user has multiple active organizations", async () => {
  const db = fakeDb({ memberships: [ownerA, { ...ownerA, organization_id: "org-b" }] });
  const result = await resolveDirectoryTenantContext(
    new Request("https://api.example/api/clients"),
    { DB: db },
    user
  );
  assert.equal(result.response.status, 409);
  assert.equal((await result.response.json()).error, "ORGANIZATION_SELECTION_REQUIRED");
});

test("directory tenant resolver honors only an explicitly requested active membership", async () => {
  const db = fakeDb({ memberships: [ownerA] });
  const result = await resolveDirectoryTenantContext(
    new Request("https://api.example/api/clients?organization_id=org-a"),
    { DB: db },
    user
  );
  assert.deepEqual(result.tenantContext, ownerA);
  assert.deepEqual(db.calls[0].params, ["user-a", "org-a"]);
});

test("directory tenant resolver denies a requested organization without membership", async () => {
  const db = fakeDb({ memberships: [] });
  const result = await resolveDirectoryTenantContext(
    new Request("https://api.example/api/clients?organization_id=org-b"),
    { DB: db },
    user
  );
  assert.equal(result.response.status, 403);
  assert.equal((await result.response.json()).error, "ORGANIZATION_ACCESS_DENIED");
});

test("clients directory query is scoped to the resolved tenant and remains paginated", async () => {
  const db = fakeDb({
    memberships: [ownerA],
    clients: [{ id: "client-a", user_id: "user-c", first_name: "Client", last_name: "A" }]
  });
  const response = await directoryList(
    new Request("https://api.example/api/clients?offset=0"),
    { DB: db },
    "clients",
    async () => ({ user }),
    resolveDirectoryTenantContext
  );
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.organization_id, "org-a");
  assert.equal(body.items.length, 1);
  const read = db.calls.find(x => x.sql.includes("FROM clients"));
  assert.match(read.sql, /WHERE c\.tenant_id = \?/);
  assert.deepEqual(read.params, ["org-a", 101, 0]);
});

test("intervenants directory query is scoped to the resolved tenant", async () => {
  const db = fakeDb({
    memberships: [ownerA],
    intervenants: [{ id: "provider-a", user_id: "user-p", first_name: "Provider" }]
  });
  const response = await directoryList(
    new Request("https://api.example/api/intervenants?offset=0"),
    { DB: db },
    "intervenants",
    async () => ({ user }),
    resolveDirectoryTenantContext
  );
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.organization_id, "org-a");
  const read = db.calls.find(x => x.sql.includes("FROM intervenants"));
  assert.match(read.sql, /WHERE i\.tenant_id = \?/);
  assert.deepEqual(read.params, ["org-a", 101, 0]);
});

test("directory endpoints reject unauthenticated callers before querying D1", async () => {
  const db = fakeDb({ memberships: [ownerA], clients: [] });
  const response = await directoryList(
    new Request("https://api.example/api/clients"),
    { DB: db },
    "clients",
    async () => null,
    resolveDirectoryTenantContext
  );
  assert.equal(response.status, 401);
  assert.equal(db.calls.length, 0);
});

test("directory resolver fails closed when tenant schema is unavailable", async () => {
  const db = fakeDb({ failMemberships: true });
  const result = await resolveDirectoryTenantContext(
    new Request("https://api.example/api/clients"),
    { DB: db },
    user
  );
  assert.equal(result.response.status, 503);
  assert.equal((await result.response.json()).error, "TENANT_SCHEMA_NOT_READY");
});

test("organization selector lists only the authenticated user's active memberships", async () => {
  const db = fakeDb({
    memberships: [
      { organization_id: "org-a", display_name: "Entreprise A", membership_role: "OWNER" },
      { organization_id: "org-b", display_name: "Entreprise B", membership_role: "MANAGER" }
    ]
  });
  const response = await listUserOrganizations(
    new Request("https://api.example/api/organizations/mine"),
    { DB: db },
    async () => ({ user })
  );
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.organizations.length, 2);
  assert.match(db.calls[0].sql, /m\.user_id = \?/);
  assert.match(db.calls[0].sql, /m\.status = 'active'/);
  assert.match(db.calls[0].sql, /o\.status = 'active'/);
  assert.deepEqual(db.calls[0].params, ["user-a"]);
});

test("organization selector rejects anonymous callers without querying D1", async () => {
  const db = fakeDb();
  const response = await listUserOrganizations(
    new Request("https://api.example/api/organizations/mine"),
    { DB: db },
    async () => null
  );
  assert.equal(response.status, 401);
  assert.equal(db.calls.length, 0);
});

test("organization selector fails closed when membership schema is unavailable", async () => {
  const db = fakeDb({ failMemberships: true });
  const response = await listUserOrganizations(
    new Request("https://api.example/api/organizations/mine"),
    { DB: db },
    async () => ({ user })
  );
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "ORGANIZATION_LIST_UNAVAILABLE");
});
