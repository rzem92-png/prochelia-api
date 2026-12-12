import test from "node:test";
import assert from "node:assert/strict";
import { handleV7Route } from "../src/v7-routes.js";

function auditDb(membership) {
  const calls = { membershipReads: 0, auditWrites: 0, membershipSql: "" };
  const DB = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async first() {
              calls.membershipReads += 1;
              calls.membershipSql = sql;
              assert.deepEqual(values, ["user-1", "org-1"]);
              if (!membership || membership.membership_status !== "active" || membership.organization_status !== "active") return null;
              return membership;
            },
            async run() {
              calls.auditWrites += 1;
              return { success: true };
            }
          };
        }
      };
    }
  };
  return { DB, calls };
}

function request(body = { action: "TEST_EVENT", result: "OK" }) {
  return new Request("https://api.example.test/api/v7/security/audit", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-belybuz-organization-id": "org-1"
    },
    body: JSON.stringify(body)
  });
}

const ownerMembership = {
  membership_id: "membership-1",
  organization_id: "org-1",
  user_id: "user-1",
  organization_role: "OWNER",
  organization_status: "active",
  membership_status: "active"
};

test("V7 audit writes require authenticated platform manager and active OWNER tenant permission", async () => {
  const { DB, calls } = auditDb(ownerMembership);
  const response = await handleV7Route(
    request(), { DB }, "/api/v7/security/audit",
    { user: { id: "user-1", role: "gerante" } }
  );
  assert.equal(response.status, 201);
  const payload = await response.json();
  assert.equal(payload.persisted, true);
  assert.equal(payload.audit.organizationId, "org-1");
  assert.equal(calls.membershipReads, 1);
  assert.equal(calls.auditWrites, 1);
  assert.match(calls.membershipSql, /JOIN organizations o ON o.id = om.organization_id/);
  assert.match(calls.membershipSql, /o.status = 'active'/);
});

test("V7 audit rejects missing authentication before touching D1", async () => {
  const { DB, calls } = auditDb(ownerMembership);
  const response = await handleV7Route(
    request(), { DB }, "/api/v7/security/audit", null
  );
  assert.equal(response.status, 401);
  assert.equal(calls.membershipReads, 0);
  assert.equal(calls.auditWrites, 0);
});

test("V7 audit rejects non-owner tenant roles even if platform role is gerante", async () => {
  const { DB, calls } = auditDb({
    ...ownerMembership,
    organization_role: "MANAGER"
  });
  const response = await handleV7Route(
    request(), { DB }, "/api/v7/security/audit",
    { user: { id: "user-1", role: "gerante" } }
  );
  assert.equal(response.status, 403);
  assert.equal(calls.membershipReads, 1);
  assert.equal(calls.auditWrites, 0);
});

test("V7 audit rejects absent or inactive organization membership", async () => {
  for (const membership of [null, { ...ownerMembership, organization_status: "suspended" }]) {
    const { DB, calls } = auditDb(membership);
    const response = await handleV7Route(
      request(), { DB }, "/api/v7/security/audit",
      { user: { id: "user-1", role: "gerante" } }
    );
    assert.equal(response.status, 403);
    assert.equal(calls.auditWrites, 0);
  }
});

test("V7 audit rejects malformed event before writing", async () => {
  const { DB, calls } = auditDb(ownerMembership);
  const response = await handleV7Route(
    request({ action: "bad action with spaces" }), { DB },
    "/api/v7/security/audit",
    { user: { id: "user-1", role: "gerante" } }
  );
  assert.equal(response.status, 400);
  assert.equal(calls.auditWrites, 0);
});
