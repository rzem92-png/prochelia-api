import test from "node:test";
import assert from "node:assert/strict";
import {
  ORGANIZATION_HEADER,
  resolveTenantContext,
  resolveTenantResource
} from "../src/tenant-context.js";

function fakeDb(row, capture = {}) {
  return {
    prepare(sql) {
      capture.sql = sql;
      return {
        bind(...values) {
          capture.values = values;
          return { async first() { return row; } };
        }
      };
    }
  };
}

test("tenant context requires authentication and explicit organization selector", async () => {
  const request = new Request("https://example.test/api/private");
  assert.equal((await resolveTenantContext(request, fakeDb(null), null)).error, "UNAUTHENTICATED");
  assert.equal((await resolveTenantContext(request, fakeDb(null), { id: "u1" })).error, "ORGANIZATION_CONTEXT_REQUIRED");
});

test("invalid organization selector is rejected before D1", async () => {
  let calls = 0;
  const db = { prepare() { calls++; throw new Error("must not query"); } };
  const request = new Request("https://example.test/api/private", {
    headers: { [ORGANIZATION_HEADER]: "../other-tenant" }
  });
  assert.equal((await resolveTenantContext(request, db, { id: "u1" })).error, "ORGANIZATION_CONTEXT_REQUIRED");
  assert.equal(calls, 0);
});

test("active membership and active organization are required", async () => {
  const capture = {};
  const request = new Request("https://example.test/api/private", {
    headers: { [ORGANIZATION_HEADER]: "org-a" }
  });
  assert.equal((await resolveTenantContext(request, fakeDb(null, capture), { id: "user-a" })).error, "ORGANIZATION_MEMBERSHIP_REQUIRED");
  assert.match(capture.sql, /om.status = 'active'/);
  assert.match(capture.sql, /o.status = 'active'/);
  assert.deepEqual(capture.values, ["user-a", "org-a"]);
});

test("permissions derive from organization membership, never platform role", async () => {
  const request = new Request("https://example.test/api/private", {
    headers: { [ORGANIZATION_HEADER]: "org-a" }
  });
  const result = await resolveTenantContext(request, fakeDb({
    membership_id: "membership-a", organization_id: "org-a",
    organization_role: "FINANCE"
  }), { id: "user-a", role: "ADMIN" }, "finance:read");
  assert.equal(result.ok, true);
  assert.deepEqual(result.tenant.permissions, ["finance:read", "finance:export"]);
  assert.equal(result.tenant.permissions.includes("finance:manage"), false);
  const denied = await resolveTenantContext(request, fakeDb({
    membership_id: "membership-a", organization_id: "org-a",
    organization_role: "FINANCE"
  }), { id: "user-a", role: "GERANTE" }, "members:manage");
  assert.equal(denied.error, "ORGANIZATION_PERMISSION_DENIED");
});

test("tenant context fails closed when D1 is unavailable", async () => {
  const request = new Request("https://example.test/api/private", {
    headers: { [ORGANIZATION_HEADER]: "org-a" }
  });
  assert.equal((await resolveTenantContext(request, null, { id: "user-a" })).error, "TENANT_DATABASE_UNAVAILABLE");
});

test("resource lookup is scoped by organization, type, ID and active link", async () => {
  const capture = {};
  const tenant = { organization_id: "org-a", membership_id: "membership-a" };
  const row = { id: "link-a", organization_id: "org-a", resource_type: "mission", resource_id: "mission-a" };
  const result = await resolveTenantResource(fakeDb(row, capture), tenant, "mission", "mission-a");
  assert.equal(result.ok, true);
  assert.deepEqual(capture.values, ["org-a", "mission", "mission-a"]);
  assert.match(capture.sql, /status = 'active'/);
});

test("resource lookup rejects invalid scope before D1 and fails closed on missing links", async () => {
  let calls = 0;
  const db = { prepare() { calls++; throw new Error("must not query"); } };
  const tenant = { organization_id: "org-a", membership_id: "m-a" };
  assert.equal((await resolveTenantResource(db, null, "mission", "m1")).error, "TENANT_CONTEXT_REQUIRED");
  assert.equal((await resolveTenantResource(db, tenant, "wallet", "w1")).error, "INVALID_TENANT_RESOURCE");
  assert.equal((await resolveTenantResource(db, tenant, "mission", "../other")).error, "INVALID_TENANT_RESOURCE");
  assert.equal(calls, 0);
  const noLink = { prepare() { return { bind() { return { async first() { return null; } }; } }; } };
  assert.equal((await resolveTenantResource(noLink, tenant, "client", "client-a")).error, "TENANT_RESOURCE_NOT_FOUND");
});

test("unknown organization roles receive no permissions", async () => {
  const request = new Request("https://example.test/api/private", {
    headers: { [ORGANIZATION_HEADER]: "org-a" }
  });
  const result = await resolveTenantContext(request, fakeDb({
    membership_id: "membership-a", organization_id: "org-a",
    organization_role: "UNRECOGNIZED"
  }), { id: "user-a" }, "finance:read");
  assert.equal(result.error, "ORGANIZATION_PERMISSION_DENIED");
});

test("only an active OWNER membership grants the dedicated NEXUS execution permission", async () => {
  const request = new Request("https://example.test/api/private", {
    headers: { [ORGANIZATION_HEADER]: "org-a" }
  });
  const owner = await resolveTenantContext(request, fakeDb({
    membership_id: "membership-owner",
    organization_id: "org-a",
    organization_role: "OWNER"
  }), { id: "owner-user", role: "ADMIN" }, "nexus:execute");
  assert.equal(owner.ok, true);
  assert.ok(owner.tenant.permissions.includes("nexus:execute"));

  const manager = await resolveTenantContext(request, fakeDb({
    membership_id: "membership-manager",
    organization_id: "org-a",
    organization_role: "MANAGER"
  }), { id: "manager-user", role: "ADMIN" }, "nexus:execute");
  assert.equal(manager.status, 403);
  assert.equal(manager.error, "ORGANIZATION_PERMISSION_DENIED");

  const finance = await resolveTenantContext(request, fakeDb({
    membership_id: "membership-finance",
    organization_id: "org-a",
    organization_role: "FINANCE"
  }), { id: "finance-user", role: "GERANTE" }, "nexus:execute");
  assert.equal(finance.status, 403);
  assert.equal(finance.error, "ORGANIZATION_PERMISSION_DENIED");
});


test("a valid membership in organization A never authorizes organization B", async () => {
  const memberships = new Map([
    ["user-a:org-a", {
      membership_id: "membership-a",
      organization_id: "org-a",
      organization_role: "OWNER"
    }]
  ]);
  const queries = [];
  const db = {
    prepare(sql) {
      return {
        bind(userId, organizationId) {
          queries.push({ sql, userId, organizationId });
          return {
            async first() {
              return memberships.get(`${userId}:${organizationId}`) || null;
            }
          };
        }
      };
    }
  };

  const orgARequest = new Request("https://example.test/api/private", {
    headers: { [ORGANIZATION_HEADER]: "org-a" }
  });
  const orgBRequest = new Request("https://example.test/api/private", {
    headers: { [ORGANIZATION_HEADER]: "org-b" }
  });

  const orgA = await resolveTenantContext(
    orgARequest, db, { id: "user-a", role: "ADMIN" }, "nexus:execute"
  );
  const orgB = await resolveTenantContext(
    orgBRequest, db, { id: "user-a", role: "ADMIN" }, "nexus:execute"
  );

  assert.equal(orgA.ok, true);
  assert.equal(orgA.tenant.organization_id, "org-a");
  assert.equal(orgB.ok, false);
  assert.equal(orgB.status, 403);
  assert.equal(orgB.error, "ORGANIZATION_MEMBERSHIP_REQUIRED");
  assert.deepEqual(
    queries.map(({ userId, organizationId }) => [userId, organizationId]),
    [["user-a", "org-a"], ["user-a", "org-b"]]
  );
  assert.ok(queries.every(({ sql }) =>
    sql.includes("om.user_id = ?") && sql.includes("om.organization_id = ?")
  ));
});
