import test from "node:test";
import assert from "node:assert/strict";
import { directoryList } from "../src/index.js";

const entityColumns = {
  clients: ["id", "user_id", "tenant_id", "address", "city", "postal_code", "created_at", "updated_at"],
  intervenants: ["id", "user_id", "tenant_id", "professional_status", "description", "service_area", "hourly_rate", "validation_status", "created_at", "updated_at"],
  organization_resource_links: ["organization_id", "resource_type", "resource_id", "status"],
  users: ["id", "first_name", "last_name", "email", "phone", "status"]
};

function membership(organizationId, role = "OWNER", status = "active", organizationStatus = "active") {
  return {
    organization_id: organizationId,
    membership_role: role,
    membership_status: status,
    organization_status: organizationStatus
  };
}

function fixture(memberships, options = {}) {
  const calls = [];
  const DB = {
    prepare(sql) {
      const statement = {
        sql,
        values: [],
        bind(...values) { this.values = values; return this; },
        async all() {
          calls.push({ sql, values: this.values });
          if (sql.startsWith("PRAGMA table_info(")) {
            const table = sql.slice("PRAGMA table_info(".length, -1);
            let columns = entityColumns[table] || [];
            if (options.missingColumn?.table === table) {
              columns = columns.filter(name => name !== options.missingColumn.column);
            }
            return { results: columns.map(name => ({ name })) };
          }
          if (sql.includes("FROM organization_memberships m")) {
            let rows = memberships.filter(row =>
              row.membership_status === "active" &&
              row.organization_status === "active" &&
              ["OWNER", "MANAGER"].includes(row.membership_role)
            );
            if (this.values.length > 1) rows = rows.filter(row => row.organization_id === this.values[1]);
            return { results: rows.slice(0, 2) };
          }
          if (sql.includes("FROM organization_resource_links l")) {
            return { results: [{ id: "resource-1", user_id: "user-1" }] };
          }
          return { results: [] };
        }
      };
      return statement;
    }
  };
  return { env: { DB }, calls };
}

const manager = { user: { id: "manager-1", role: "gerante" } };
function request(path, organizationId) {
  const url = new URL("https://api.example.test" + path);
  if (organizationId) url.searchParams.set("organization_id", organizationId);
  return new Request(url, { headers: { cookie: "prochelia_session=fixture" } });
}

for (const kind of ["clients", "intervenants"]) {
  const resourceType = kind === "clients" ? "client" : "intervenant";

  test(kind + " directory is scoped to an active organization membership and active resource link", async () => {
    const fx = fixture([membership("org-a"), membership("org-b")]);
    const response = await directoryList(request("/api/" + kind, "org-a"), fx.env, kind, async () => manager);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(body.scope, { tenant_scoped: true, organization_id: "org-a" });
    assert.equal(body.items.length, 1);
    const membershipRead = fx.calls.find(call => call.sql.includes("FROM organization_memberships m"));
    assert.deepEqual(membershipRead.values, ["manager-1", "org-a"]);
    const resourceRead = fx.calls.find(call => call.sql.includes("FROM organization_resource_links l"));
    assert.ok(resourceRead);
    assert.match(resourceRead.sql, /l\.organization_id = \?/);
    assert.match(resourceRead.sql, /l\.resource_type = \?/);
    assert.match(resourceRead.sql, /l\.status = 'active'/);
    assert.match(resourceRead.sql, new RegExp("JOIN " + kind + " [ci]"));
    assert.match(resourceRead.sql, /\.tenant_id = l\.organization_id/);
    assert.deepEqual(resourceRead.values, ["org-a", resourceType, 101, 0]);
  });

  test(kind + " directory rejects a user without an active manager membership", async () => {
    const fx = fixture([membership("org-a", "PROVIDER")]);
    const response = await directoryList(request("/api/" + kind, "org-a"), fx.env, kind, async () => manager);
    const body = await response.json();
    assert.equal(response.status, 403);
    assert.equal(body.error, "ORGANIZATION_ACCESS_DENIED");
    assert.equal(fx.calls.some(call => call.sql.includes("FROM organization_resource_links l")), false);
  });

  test(kind + " directory requires explicit organization selection for multiple memberships", async () => {
    const fx = fixture([membership("org-a"), membership("org-b")]);
    const response = await directoryList(request("/api/" + kind), fx.env, kind, async () => manager);
    const body = await response.json();
    assert.equal(response.status, 409);
    assert.equal(body.error, "ORGANIZATION_SELECTION_REQUIRED");
    assert.equal(fx.calls.some(call => call.sql.includes("FROM organization_resource_links l")), false);
  });

  test(kind + " directory fails closed if tenant_id is absent", async () => {
    const fx = fixture([membership("org-a")], { missingColumn: { table: kind, column: "tenant_id" } });
    const response = await directoryList(request("/api/" + kind, "org-a"), fx.env, kind, async () => manager);
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.equal(body.error, "DIRECTORY_TENANT_SCHEMA_NOT_READY");
    assert.equal(fx.calls.some(call => call.sql.includes("FROM organization_resource_links l")), false);
  });
}

test("directory does not accept a missing session", async () => {
  const fx = fixture([membership("org-a")]);
  const response = await directoryList(request("/api/clients", "org-a"), fx.env, "clients", async () => null);
  assert.equal(response.status, 401);
  assert.equal(fx.calls.length, 0);
});

test("directory rejects unsupported resource kinds", async () => {
  const fx = fixture([membership("org-a")]);
  const response = await directoryList(request("/api/clients", "org-a"), fx.env, "payments", async () => manager);
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, "INVALID_DIRECTORY_KIND");
  assert.equal(fx.calls.length, 0);
});


function isolationFixture({ memberships, resources, links }) {
  const calls = [];
  const DB = {
    prepare(sql) {
      const statement = {
        sql,
        values: [],
        bind(...values) { this.values = values; return this; },
        async all() {
          calls.push({ sql, values: this.values });
          if (sql.startsWith("PRAGMA table_info(")) {
            const table = sql.slice("PRAGMA table_info(".length, -1);
            return { results: (entityColumns[table] || []).map(name => ({ name })) };
          }
          if (sql.includes("FROM organization_memberships m")) {
            const [userId, requestedOrganizationId] = this.values;
            const rows = memberships.filter(row =>
              row.user_id === userId &&
              row.membership_status === "active" &&
              row.organization_status === "active" &&
              ["OWNER", "MANAGER"].includes(row.membership_role) &&
              (!requestedOrganizationId || row.organization_id === requestedOrganizationId)
            );
            return { results: rows.slice(0, 2) };
          }
          if (sql.includes("FROM organization_resource_links l")) {
            const [organizationId, resourceType, limit, offset] = this.values;
            const visible = links
              .filter(link =>
                link.organization_id === organizationId &&
                link.resource_type === resourceType &&
                link.status === "active"
              )
              .map(link => {
                const resource = resources.find(row => row.id === link.resource_id);
                if (!resource || resource.tenant_id !== link.organization_id) return null;
                return resource;
              })
              .filter(Boolean)
              .sort((left, right) => left.id.localeCompare(right.id))
              .slice(offset, offset + limit);
            return { results: visible };
          }
          return { results: [] };
        }
      };
      return statement;
    }
  };
  return { env: { DB }, calls };
}

test("directory A cannot read resources from organization B, even through a forged resource link", async () => {
  const fx = isolationFixture({
    memberships: [
      { user_id: "manager-1", ...membership("org-a") },
      { user_id: "other-manager", ...membership("org-b") }
    ],
    resources: [
      { id: "client-a", tenant_id: "org-a" },
      { id: "client-b", tenant_id: "org-b" }
    ],
    links: [
      { organization_id: "org-a", resource_type: "client", resource_id: "client-a", status: "active" },
      { organization_id: "org-a", resource_type: "client", resource_id: "client-b", status: "active" },
      { organization_id: "org-b", resource_type: "client", resource_id: "client-a", status: "active" }
    ]
  });
  const response = await directoryList(
    request("/api/clients", "org-a"),
    fx.env,
    "clients",
    async () => manager
  );
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(body.items.map(row => row.id), ["client-a"]);
  assert.deepEqual(body.scope, { tenant_scoped: true, organization_id: "org-a" });
  const resourceRead = fx.calls.find(call => call.sql.includes("FROM organization_resource_links l"));
  assert.ok(resourceRead);
  assert.match(resourceRead.sql, /l\.organization_id = \?/);
  assert.match(resourceRead.sql, /c\.tenant_id = l\.organization_id/);
  assert.match(resourceRead.sql, /l\.status = 'active'/);
  assert.deepEqual(resourceRead.values, ["org-a", "client", 101, 0]);
});

test("directory refuses a forged organization identifier not present in the session membership", async () => {
  const fx = isolationFixture({
    memberships: [{ user_id: "manager-1", ...membership("org-a") }],
    resources: [{ id: "client-a", tenant_id: "org-a" }],
    links: [{ organization_id: "org-a", resource_type: "client", resource_id: "client-a", status: "active" }]
  });
  const response = await directoryList(
    request("/api/clients", "org-b"),
    fx.env,
    "clients",
    async () => manager
  );
  const body = await response.json();

  assert.equal(response.status, 403);
  assert.equal(body.error, "ORGANIZATION_ACCESS_DENIED");
  assert.equal(fx.calls.some(call => call.sql.includes("FROM organization_resource_links l")), false);
});

test("directory refuses suspended memberships and suspended organizations", async () => {
  for (const candidate of [
    membership("org-a", "OWNER", "suspended", "active"),
    membership("org-a", "OWNER", "active", "suspended")
  ]) {
    const fx = isolationFixture({
      memberships: [{ user_id: "manager-1", ...candidate }],
      resources: [{ id: "client-a", tenant_id: "org-a" }],
      links: [{ organization_id: "org-a", resource_type: "client", resource_id: "client-a", status: "active" }]
    });
    const response = await directoryList(
      request("/api/clients", "org-a"),
      fx.env,
      "clients",
      async () => manager
    );
    assert.equal(response.status, 403);
    assert.equal(fx.calls.some(call => call.sql.includes("FROM organization_resource_links l")), false);
  }
});


test("explicit organization header takes precedence over query selection and remains membership-scoped", async () => {
  const fx = isolationFixture({
    memberships: [
      { user_id: "manager-1", ...membership("org-a") },
      { user_id: "manager-1", ...membership("org-b") }
    ],
    resources: [
      { id: "client-a", tenant_id: "org-a" },
      { id: "client-b", tenant_id: "org-b" }
    ],
    links: [
      { organization_id: "org-a", resource_type: "client", resource_id: "client-a", status: "active" },
      { organization_id: "org-b", resource_type: "client", resource_id: "client-b", status: "active" }
    ]
  });
  const url = new URL("https://api.example.test/api/clients?organization_id=org-a");
  const response = await directoryList(
    new Request(url, { headers: { cookie: "prochelia_session=fixture", "x-organization-id": "org-b" } }),
    fx.env,
    "clients",
    async () => manager
  );
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(body.items.map(row => row.id), ["client-b"]);
  assert.deepEqual(body.scope, { tenant_scoped: true, organization_id: "org-b" });
  const membershipRead = fx.calls.find(call => call.sql.includes("FROM organization_memberships m"));
  assert.deepEqual(membershipRead.values, ["manager-1", "org-b"]);
  const resourceRead = fx.calls.find(call => call.sql.includes("FROM organization_resource_links l"));
  assert.deepEqual(resourceRead.values, ["org-b", "client", 101, 0]);
});

test("global gerante role alone never grants directory access without an active organization membership", async () => {
  const fx = isolationFixture({
    memberships: [],
    resources: [{ id: "client-a", tenant_id: "org-a" }],
    links: [{ organization_id: "org-a", resource_type: "client", resource_id: "client-a", status: "active" }]
  });
  const response = await directoryList(
    request("/api/clients", "org-a"),
    fx.env,
    "clients",
    async () => ({ user: { id: "manager-1", role: "gerante" } })
  );
  const body = await response.json();

  assert.equal(response.status, 403);
  assert.equal(body.error, "ORGANIZATION_ACCESS_DENIED");
  assert.equal(fx.calls.some(call => call.sql.includes("FROM organization_resource_links l")), false);
});
