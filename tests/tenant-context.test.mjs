import test from "node:test";
import assert from "node:assert/strict";
import { resolveOrganizationContext } from "../src/tenant-context.js";

function dbWith(rows, shouldThrow = false) {
  return { prepare(sql) {
    assert.match(sql, /organization_memberships/);
    assert.match(sql, /JOIN organizations/);
    return { bind(userId) {
      assert.equal(userId, "user-1");
      return { async all() {
        if (shouldThrow) throw new Error("schema unavailable");
        return { results: rows };
      }};
    }};
  }};
}
const one = [{ organization_id: "org-a", organization_status: "active", membership_role: "OWNER", membership_status: "active" }];

test("requires authenticated server session", async () => {
  assert.deepEqual(await resolveOrganizationContext({ db: dbWith(one), auth: null }), { ok: false, status: 401, error: "UNAUTHENTICATED" });
});
test("resolves one active membership from server identity", async () => {
  const result = await resolveOrganizationContext({ db: dbWith(one), auth: { user: { id: "user-1", role: "gerante" } } });
  assert.equal(result.ok, true);
  assert.equal(result.organizationId, "org-a");
  assert.equal(result.actorId, "user-1");
  assert.equal(result.membershipRole, "OWNER");
});
test("requires explicit selection for multiple organizations", async () => {
  const rows = [...one, { ...one[0], organization_id: "org-b", membership_role: "MANAGER" }];
  const result = await resolveOrganizationContext({ db: dbWith(rows), auth: { user: { id: "user-1" } } });
  assert.equal(result.status, 409);
  assert.equal(result.error, "ORGANIZATION_SELECTION_REQUIRED");
});
test("allows only an active membership in the requested organization", async () => {
  const result = await resolveOrganizationContext({ db: dbWith(one), auth: { user: { id: "user-1" } }, requestedOrganizationId: "org-b" });
  assert.equal(result.status, 403);
});
test("does not grant access when no active membership exists", async () => {
  const result = await resolveOrganizationContext({ db: dbWith([]), auth: { user: { id: "user-1" } } });
  assert.equal(result.status, 403);
});
test("fails closed on database or schema errors", async () => {
  const result = await resolveOrganizationContext({ db: dbWith([], true), auth: { user: { id: "user-1" } } });
  assert.equal(result.status, 503);
});
test("fails closed when database binding is missing", async () => {
  const result = await resolveOrganizationContext({ db: null, auth: { user: { id: "user-1" } } });
  assert.equal(result.status, 503);
});
test("does not accept caller-supplied actor identity", async () => {
  const result = await resolveOrganizationContext({ db: dbWith(one), auth: { user: { id: "user-1" } }, actorId: "attacker", requestedOrganizationId: "org-a" });
  assert.equal(result.actorId, "user-1");
});
