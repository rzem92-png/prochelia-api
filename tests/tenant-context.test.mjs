import test from "node:test";
import assert from "node:assert/strict";
import {
  ORGANIZATION_HEADER,
  resolveTenantContext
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

test("tenant context requires an authenticated user and explicit organization selector", async () => {
  const request = new Request("https://example.test/api/private");
  assert.deepEqual(await resolveTenantContext(request, fakeDb(null), null), {
    ok: false, status: 401, error: "UNAUTHENTICATED"
  });
  assert.deepEqual(await resolveTenantContext(request, fakeDb(null), { id: "u1" }), {
    ok: false, status: 400, error: "ORGANIZATION_CONTEXT_REQUIRED"
  });
});

test("tenant context validates organization selector before querying D1", async () => {
  let calls = 0;
  const db = { prepare() { calls++; throw new Error("must not query"); } };
  const request = new Request("https://example.test/api/private", {
    headers: { [ORGANIZATION_HEADER]: "../other-tenant" }
  });
  const result = await resolveTenantContext(request, db, { id: "u1" });
  assert.equal(result.error, "ORGANIZATION_CONTEXT_REQUIRED");
  assert.equal(calls, 0);
});

test("tenant context requires an active membership in an active organization", async () => {
  const capture = {};
  const request = new Request("https://example.test/api/private", {
    headers: { [ORGANIZATION_HEADER]: "org-a" }
  });
  const result = await resolveTenantContext(request, fakeDb(null, capture), { id: "user-a" });
  assert.equal(result.error, "ORGANIZATION_MEMBERSHIP_REQUIRED");
  assert.match(capture.sql, /om\.status = 'active'/);
  assert.match(capture.sql, /o\.status = 'active'/);
  assert.deepEqual(capture.values, ["user-a", "org-a"]);
});

test("tenant context returns only the membership role and organization permissions", async () => {
  const capture = {};
  const db = fakeDb({
    membership_id: "membership-a",
    organization_id: "org-a",
    user_id: "user-a",
    organization_role: "FINANCE",
    organization_status: "active",
    membership_status: "active"
  }, capture);
  const request = new Request("https://example.test/api/private", {
    headers: { [ORGANIZATION_HEADER]: "org-a" }
  });
  const result = await resolveTenantContext(request, db, { id: "user-a", role: "ADMIN" }, "finance:read");
  assert.equal(result.ok, true);
  assert.equal(result.tenant.organization_id, "org-a");
  assert.equal(result.tenant.role, "FINANCE");
  assert.deepEqual(result.tenant.permissions, ["finance:read", "finance:export"]);
  assert.equal(result.tenant.permissions.includes("finance:manage"), false);
  assert.deepEqual(capture.values, ["user-a", "org-a"]);
});

test("platform role does not bypass organization membership or organization permissions", async () => {
  const request = new Request("https://example.test/api/private", {
    headers: { [ORGANIZATION_HEADER]: "org-a" }
  });
  const noMembership = await resolveTenantContext(request, fakeDb(null), { id: "platform-admin", role: "ADMIN" }, "finance:read");
  assert.equal(noMembership.status, 403);
  const financeMembership = await resolveTenantContext(request, fakeDb({
    membership_id: "membership-a",
    organization_id: "org-a",
    organization_role: "FINANCE"
  }), { id: "user-a", role: "GERANTE" }, "members:manage");
  assert.equal(financeMembership.error, "ORGANIZATION_PERMISSION_DENIED");
});

test("tenant context fails closed when D1 is unavailable", async () => {
  const request = new Request("https://example.test/api/private", {
    headers: { [ORGANIZATION_HEADER]: "org-a" }
  });
  assert.equal((await resolveTenantContext(request, null, { id: "user-a" })).error, "TENANT_DATABASE_UNAVAILABLE");
});


test("tenant resource lookup is constrained by organization, type, ID and active link", async () => {
  const calls = [];
  const row = { id: "link-a", organization_id: "org-a", resource_type: "mission", resource_id: "mission-a" };
  const db = {
    prepare(sql) {
      calls.push({ sql });
      return {
        bind(...values) {
          calls[calls.length - 1].values = values;
          return { async first() { return row; } };
        }
      };
    }
  };
  const tenant = { organization_id: "org-a", membership_id: "membership-a" };
  const { resolveTenantResource } = await import("../src/tenant-context.js");
  const result = await resolveTenantResource(db, tenant, "mission", "mission-a");
  assert.equal(result.ok, true);
  assert.deepEqual(calls[0].values, ["org-a", "mission", "mission-a"]);
  assert.match(calls[0].sql, /organization_id = \?/);
  assert.match(calls[0].sql, /resource_type = \?/);
  assert.match(calls[0].sql, /resource_id = \?/);
  assert.match(calls[0].sql, /status = 'active'/);
});

test("tenant resource lookup rejects missing tenant context, invalid types and invalid IDs before D1", async () => {
  let calls = 0;
  const db = { prepare() { calls++; throw new Error("must not query"); } };
  const { resolveTenantResource } = await import("../src/tenant-context.js");
  assert.equal((await resolveTenantResource(db, null, "mission", "m1")).error, "TENANT_CONTEXT_REQUIRED");
  assert.equal((await resolveTenantResource(db, { organization_id: "org-a", membership_id: "m-a" }, "wallet", "w1")).error, "INVALID_TENANT_RESOURCE");
  assert.equal((await resolveTenantResource(db, { organization_id: "org-a", membership_id: "m-a" }, "mission", "../other")).error, "INVALID_TENANT_RESOURCE");
  assert.equal(calls, 0);
});

test("tenant resource lookup fails closed when the active organization link is absent or D1 fails", async () => {
  const { resolveTenantResource } = await import("../src/tenant-context.js");
  const tenant = { organization_id: "org-a", membership_id: "membership-a" };
  const noLinkDb = { prepare() { return { bind() { return { async first() { return null; } }; } }; } };
  assert.deepEqual(await resolveTenantResource(noLinkDb, tenant, "client", "client-b"), {
    ok: false, status: 404, error: "TENANT_RESOURCE_NOT_FOUND"
  });
  const brokenDb = { prepare() { throw new Error("D1 unavailable"); } };
  assert.equal((await resolveTenantResource(brokenDb, tenant, "client", "client-a")).error, "TENANT_RESOURCE_UNAVAILABLE");
});

test("unknown organization roles receive no permissions", async () => {
  const request = new Request("https://example.test/api/private", {
    headers: { [ORGANIZATION_HEADER]: "org-a" }
  });
  const result = await resolveTenantContext(request, fakeDb({
    membership_id: "membership-a",
    organization_id: "org-a",
    organization_role: "UNRECOGNIZED"
  }), { id: "user-a" }, "finance:read");
  assert.equal(result.error, "ORGANIZATION_PERMISSION_DENIED");
});


test("only an active OWNER membership grants dedicated NEXUS execution permission", async () => {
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
});
