import test from "node:test";
import assert from "node:assert/strict";
import { listTenantMissions } from "../src/index.js";

function fixture({ memberships = [], missionRows = [], failMissionRead = false } = {}) {
  const calls = [];
  const DB = {
    prepare(sql) {
      return {
        bind(...params) {
          return {
            async all() {
              calls.push({ sql, params });
              if (sql.includes("FROM organization_memberships m JOIN organizations o")) {
                return { results: memberships };
              }
              if (sql.includes("FROM missions m")) {
                if (failMissionRead) throw new Error("simulated D1 read failure");
                return { results: missionRows };
              }
              throw new Error("Unexpected SQL: " + sql);
            }
          };
        }
      };
    }
  };
  return { env: { DB }, calls };
}

const managerMembership = (role = "OWNER", organizationId = "org-a") => ({
  organization_id: organizationId,
  organization_status: "active",
  membership_role: role,
  membership_status: "active"
});

const mission = {
  id: "mission-a",
  client_id: "client-a",
  intervenant_id: "provider-a",
  prestation_id: "service-a",
  start_at: "2026-12-22T09:00:00Z",
  end_at: "2026-12-22T11:00:00Z",
  address: "10 rue de test",
  price_client: 80,
  price_intervenant: 60,
  commission: 20,
  status: "requested",
  created_at: "2026-12-21T10:00:00Z",
  updated_at: "2026-12-21T10:00:00Z"
};

function request(path = "/api/missions") {
  return new Request("https://api.example.test" + path, { method: "GET" });
}

async function body(response) {
  return response.json();
}

test("company OWNER reads only missions explicitly assigned to the selected active tenant", async () => {
  const { env, calls } = fixture({ memberships: [managerMembership()], missionRows: [mission] });
  const response = await listTenantMissions(request(), env, async () => ({
    user: { id: "user-owner", role: "gerante" }
  }));
  const result = await body(response);

  assert.equal(response.status, 200);
  assert.deepEqual(result.scope, { type: "organization", organization_id: "org-a", role: "OWNER" });
  assert.equal(result.read_only, true);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].id, "mission-a");

  const missionQuery = calls.find(call => call.sql.includes("FROM missions m"));
  assert.ok(missionQuery);
  assert.match(missionQuery.sql, /WHERE m\.tenant_id = \?/);
  assert.deepEqual(missionQuery.params, ["org-a", 51, 0]);
  assert.match(missionQuery.sql, /^\s*SELECT/i);
});

test("FINANCE membership cannot read operational mission details", async () => {
  const { env, calls } = fixture({ memberships: [managerMembership("FINANCE")] });
  const response = await listTenantMissions(request(), env, async () => ({
    user: { id: "user-finance", role: "gerante" }
  }));
  const result = await body(response);

  assert.equal(response.status, 403);
  assert.equal(result.error, "MISSION_ACCESS_DENIED");
  assert.equal(calls.some(call => call.sql.includes("FROM missions m")), false);
});

test("a global manager role without an active company membership is denied", async () => {
  const { env, calls } = fixture();
  const response = await listTenantMissions(request(), env, async () => ({
    user: { id: "user-manager", role: "gerante" }
  }));
  const result = await body(response);

  assert.equal(response.status, 403);
  assert.equal(result.error, "ACTIVE_ORGANIZATION_REQUIRED");
  assert.equal(calls.some(call => call.sql.includes("FROM missions m")), false);
});

test("a client sees only their own legacy unassigned missions and no provider financial details", async () => {
  const { env, calls } = fixture({ missionRows: [mission] });
  const response = await listTenantMissions(request(), env, async () => ({
    user: { id: "client-user", role: "client" }
  }));
  const result = await body(response);

  assert.equal(response.status, 200);
  assert.deepEqual(result.scope, { type: "personal" });
  assert.deepEqual(result.items[0], {
    id: "mission-a",
    prestation_id: "service-a",
    start_at: mission.start_at,
    end_at: mission.end_at,
    address: mission.address,
    price_client: 80,
    status: "requested",
    created_at: mission.created_at,
    updated_at: mission.updated_at
  });

  const missionQuery = calls.find(call => call.sql.includes("FROM missions m"));
  assert.match(missionQuery.sql, /m\.tenant_id IS NULL/);
  assert.match(missionQuery.sql, /SELECT id FROM clients WHERE user_id = \? AND tenant_id IS NULL/);
  assert.deepEqual(missionQuery.params, ["client-user", 51, 0]);
});

test("an intervenant sees only their own legacy unassigned missions and no client financial details", async () => {
  const { env, calls } = fixture({ missionRows: [mission] });
  const response = await listTenantMissions(request(), env, async () => ({
    user: { id: "provider-user", role: "intervenant" }
  }));
  const result = await body(response);

  assert.equal(response.status, 200);
  assert.deepEqual(result.items[0], {
    id: "mission-a",
    prestation_id: "service-a",
    start_at: mission.start_at,
    end_at: mission.end_at,
    address: mission.address,
    price_intervenant: 60,
    status: "requested",
    created_at: mission.created_at,
    updated_at: mission.updated_at
  });

  const missionQuery = calls.find(call => call.sql.includes("FROM missions m"));
  assert.match(missionQuery.sql, /m\.tenant_id IS NULL/);
  assert.match(missionQuery.sql, /SELECT id FROM intervenants WHERE user_id = \? AND tenant_id IS NULL/);
  assert.deepEqual(missionQuery.params, ["provider-user", 51, 0]);
});

test("ambiguous multi-organization membership requires explicit selection and does not query missions", async () => {
  const { env, calls } = fixture({
    memberships: [managerMembership("OWNER", "org-a"), managerMembership("MANAGER", "org-b")]
  });
  const response = await listTenantMissions(request(), env, async () => ({
    user: { id: "multi-org-user", role: "gerante" }
  }));
  const result = await body(response);

  assert.equal(response.status, 409);
  assert.equal(result.error, "ORGANIZATION_SELECTION_REQUIRED");
  assert.equal(calls.some(call => call.sql.includes("FROM missions m")), false);
});

test("invalid offset is rejected before mission data is queried", async () => {
  const { env, calls } = fixture({ memberships: [managerMembership()] });
  const response = await listTenantMissions(request("/api/missions?offset=-1"), env, async () => ({
    user: { id: "user-owner", role: "gerante" }
  }));
  const result = await body(response);

  assert.equal(response.status, 400);
  assert.equal(result.error, "INVALID_OFFSET");
  assert.equal(calls.some(call => call.sql.includes("FROM missions m")), false);
});

test("D1 mission read failures fail closed without returning an empty success", async () => {
  const { env } = fixture({ memberships: [managerMembership()], failMissionRead: true });
  const response = await listTenantMissions(request(), env, async () => ({
    user: { id: "user-owner", role: "gerante" }
  }));
  const result = await body(response);

  assert.equal(response.status, 503);
  assert.equal(result.error, "MISSION_READ_UNAVAILABLE");
});

test("unauthenticated callers cannot list missions", async () => {
  const { env, calls } = fixture();
  const response = await listTenantMissions(request(), env, async () => null);
  const result = await body(response);

  assert.equal(response.status, 401);
  assert.equal(result.error, "UNAUTHENTICATED");
  assert.equal(calls.length, 0);
});

test("mission listing route is GET-only for reads and preserves the disabled POST gate", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const start = source.indexOf("if (url.pathname === '/api/missions') {");
  assert.notEqual(start, -1);
  const end = source.indexOf("\n  }", start);
  const route = source.slice(start, end);
  assert.match(route, /request\.method === 'GET'.*listTenantMissions/);
  assert.match(route, /request\.method === 'POST'.*postMissions/);
});


test("an organization CLIENT membership sees only that client's tenant missions", async () => {
  const { env, calls } = fixture({ memberships: [managerMembership("CLIENT")], missionRows: [mission] });
  const response = await listTenantMissions(request(), env, async () => ({
    user: { id: "org-client-user", role: "client" }
  }));
  const result = await body(response);

  assert.equal(response.status, 200);
  assert.deepEqual(result.scope, { type: "organization", organization_id: "org-a", role: "CLIENT" });
  assert.equal(result.items[0].price_client, 80);
  assert.equal("price_intervenant" in result.items[0], false);
  assert.equal("commission" in result.items[0], false);
  const missionQuery = calls.find(call => call.sql.includes("FROM missions m"));
  assert.match(missionQuery.sql, /m\.tenant_id = \? AND m\.client_id IN/);
  assert.match(missionQuery.sql, /clients WHERE user_id = \? AND tenant_id = \?/);
  assert.deepEqual(missionQuery.params, ["org-a", "org-client-user", "org-a", 51, 0]);
});

test("an organization PROVIDER membership sees only that provider's tenant missions", async () => {
  const { env, calls } = fixture({ memberships: [managerMembership("PROVIDER")], missionRows: [mission] });
  const response = await listTenantMissions(request(), env, async () => ({
    user: { id: "org-provider-user", role: "intervenant" }
  }));
  const result = await body(response);

  assert.equal(response.status, 200);
  assert.equal(result.items[0].price_intervenant, 60);
  assert.equal("price_client" in result.items[0], false);
  assert.equal("commission" in result.items[0], false);
  const missionQuery = calls.find(call => call.sql.includes("FROM missions m"));
  assert.match(missionQuery.sql, /m\.tenant_id = \? AND m\.intervenant_id IN/);
  assert.match(missionQuery.sql, /intervenants WHERE user_id = \? AND tenant_id = \?/);
  assert.deepEqual(missionQuery.params, ["org-a", "org-provider-user", "org-a", 51, 0]);
});
