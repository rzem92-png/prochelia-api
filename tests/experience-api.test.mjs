import test from "node:test";
import assert from "node:assert/strict";
import { handleExperienceRoute } from "../src/experience-api.js";

const manager = { user: { id: "owner-1", role: "GERANTE", tenant_id: "tenant-a", tenant_role: "OWNER" } };
const client = { user: { id: "client-1", role: "CLIENT", tenant_id: "tenant-a", tenant_role: "MEMBER" } };
function dbMock() {
  const calls = [];
  return { calls, prepare(sql) {
    return { sql, values: [], bind(...values) { this.values = values; return this; },
      async run() { calls.push({ sql: this.sql, values: this.values }); return { success: true, meta: { changes: 1 } }; },
      async first() { calls.push({ sql: this.sql, values: this.values }); return null; },
      async all() { calls.push({ sql: this.sql, values: this.values }); return { success: true, results: [] }; }
    };
  }};
}
const req = (path, method = "GET", body) => new Request("https://example.test" + path, {
  method, headers: body ? { "content-type": "application/json" } : {},
  ...(body ? { body: JSON.stringify(body) } : {})
});

test("experience routes ignore unrelated paths", async () => {
  assert.equal(await handleExperienceRoute(req("/api/elsewhere"), { DB: dbMock() }, manager), null);
});
test("experience routes deny anonymous and non-manager users before database access", async () => {
  for (const auth of [null, client]) {
    const DB = dbMock();
    const response = await handleExperienceRoute(req("/api/experience/missions"), { DB }, auth);
    assert.equal(response.status, auth ? 403 : 401);
    assert.equal(DB.calls.length, 0);
  }
});
test("mission creation is tenant-scoped and persists only validated fields", async () => {
  const DB = dbMock();
  const response = await handleExperienceRoute(req("/api/experience/missions", "POST", {
    title: "Atelier collectif", objective: "Créer un atelier",
    successCriteria: ["Atelier réalisé"]
  }), { DB }, manager);
  const payload = await response.json();
  assert.equal(response.status, 201);
  assert.equal(payload.mission.tenantId, "tenant-a");
  assert.equal(payload.mission.ownerId, "owner-1");
  assert.equal(DB.calls.length, 1);
  assert.match(DB.calls[0].sql, /INSERT INTO experience_missions/);
  assert.equal(DB.calls[0].values[1], "tenant-a");
});
test("mission list query is tenant-filtered", async () => {
  const DB = dbMock();
  const response = await handleExperienceRoute(req("/api/experience/missions"), { DB }, manager);
  assert.equal(response.status, 200);
  assert.match(DB.calls[0].sql, /WHERE tenant_id = \?/);
  assert.equal(DB.calls[0].values[0], "tenant-a");
});
