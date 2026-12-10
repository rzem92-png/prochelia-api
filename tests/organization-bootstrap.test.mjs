import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import worker from "../src/index.js";

const token = "organization-bootstrap-test-session";
const tokenHash = createHash("sha256").update(token).digest("base64url");
const cookie = `prochelia_session=${encodeURIComponent(token)}`;

function fakeDb({ role = "gerante", userId = "manager-1", failBatch = false } = {}) {
  const calls = [];
  let organizationCount = 0;
  let organizationsCreated = false;
  const db = {
    calls,
    prepare(sql) {
      const statement = {
        sql,
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          calls.push({ kind: "first", sql, values: this.values });
          if (sql.includes("FROM sessions s")) {
            if (this.values[0] !== tokenHash) return null;
            return {
              id: userId, role, email: "manager@example.test",
              first_name: "Initial", last_name: "Manager", phone: null,
              status: "active", created_at: "2026-01-01", updated_at: "2026-01-01",
              session_id: "session-1"
            };
          }
          if (sql.includes("sqlite_master") && sql.includes("organizations")) return { name: "organizations" };
          if (sql.includes("sqlite_master") && sql.includes("organization_memberships")) return { name: "organization_memberships" };
          if (sql.includes("FROM users")) return { id: "manager-1" };
          if (sql.includes("COUNT(*) AS total FROM organizations")) return { total: organizationCount };
          return null;
        },
        async all() {
          calls.push({ kind: "all", sql, values: this.values });
          return { results: organizationsCreated ? [{
            id: "belybuz-initial-organization",
            display_name: "BELYBUZ France",
            legal_name: "BELYBUZ SAS",
            country_code: "FR",
            status: "active",
            role: "OWNER"
          }] : [] };
        },
        async run() {
          calls.push({ kind: "run", sql, values: this.values });
          return { meta: { changes: 1 } };
        }
      };
      return statement;
    },
    async batch(statements) {
      calls.push({ kind: "batch", statements: statements.map(s => ({ sql: s.sql, values: s.values })) });
      if (failBatch) throw new Error("simulated atomic batch failure");
      organizationCount = 1;
      organizationsCreated = true;
      return [];
    }
  };
  return db;
}

function request(method = "POST", body = { display_name: "BELYBUZ France", legal_name: "BELYBUZ SAS", country_code: "FR" }) {
  return new Request("https://api.example.test/api/organizations", {
    method,
    headers: {
      cookie,
      ...(method === "POST" ? { "content-type": "application/json" } : {})
    },
    ...(method === "POST" ? { body: JSON.stringify(body) } : {})
  });
}

test("organization bootstrap requires an authenticated session", async () => {
  const response = await worker.fetch(new Request("https://api.example.test/api/organizations", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ display_name: "BELYBUZ" })
  }), { DB: fakeDb() });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "UNAUTHENTICATED");
});

test("only the gerante role can create the first organization", async () => {
  const db = fakeDb({ role: "client" });
  const response = await worker.fetch(request(), { DB: db });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "FORBIDDEN");
  assert.equal(db.calls.some(call => call.sql?.includes("sqlite_master")), false);
  assert.equal(db.calls.some(call => call.kind === "batch"), false);
});

test("a later gerante cannot bootstrap the first organization", async () => {
  const db = fakeDb({ role: "gerante", userId: "manager-2" });
  const response = await worker.fetch(request(), { DB: db });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "INITIAL_MANAGER_REQUIRED");
  assert.equal(db.calls.some(call => call.kind === "batch"), false);
});

test("first organization and OWNER membership are submitted in one atomic D1 batch", async () => {
  const db = fakeDb();
  const response = await worker.fetch(request(), { DB: db });
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.created, true);
  assert.equal(body.organization.id, "belybuz-initial-organization");
  assert.equal(body.organization.membership_role, "OWNER");
  const batch = db.calls.find(call => call.kind === "batch");
  assert.ok(batch);
  assert.equal(batch.statements.length, 2);
  assert.match(batch.statements[0].sql, /INSERT INTO organizations/);
  assert.match(batch.statements[1].sql, /INSERT INTO organization_memberships/);
  assert.match(batch.statements[1].sql, /'OWNER', 'active'/);
  assert.equal(db.calls.some(call => call.kind === "run" && /INSERT INTO (organizations|organization_memberships)/.test(call.sql)), false);
});

test("a second first-organization attempt is refused after the organization exists", async () => {
  const db = fakeDb();
  const first = await worker.fetch(request(), { DB: db });
  assert.equal(first.status, 201);
  const second = await worker.fetch(request(), { DB: db });
  assert.equal(second.status, 409);
  assert.equal((await second.json()).error, "INITIAL_ORGANIZATION_ALREADY_EXISTS");
  assert.equal(db.calls.filter(call => call.kind === "batch").length, 1);
});

test("invalid organization payload is rejected before schema reads or writes", async () => {
  const db = fakeDb();
  const response = await worker.fetch(request("POST", { display_name: "x", country_code: "France" }), { DB: db });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, "INVALID_ORGANIZATION_DATA");
  assert.equal(db.calls.some(call => call.sql?.includes("sqlite_master")), false);
  assert.equal(db.calls.some(call => call.kind === "batch"), false);
});

test("an atomic batch failure returns conflict without a second write path", async () => {
  const db = fakeDb({ failBatch: true });
  const response = await worker.fetch(request(), { DB: db });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "ORGANIZATION_BOOTSTRAP_CONFLICT");
  assert.equal(db.calls.filter(call => call.kind === "batch").length, 1);
  assert.equal(db.calls.some(call => call.kind === "run" && /INSERT INTO (organizations|organization_memberships)/.test(call.sql)), false);
});

test("organization listing is restricted to the authenticated user's active memberships", async () => {
  const db = fakeDb();
  const response = await worker.fetch(request("GET"), { DB: db });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.organizations.length, 0);
  const query = db.calls.find(call => call.kind === "all");
  assert.ok(query);
  assert.match(query.sql, /om\.user_id = \?/);
  assert.match(query.sql, /om\.status = 'active'/);
  assert.match(query.sql, /o\.status = 'active'/);
  assert.deepEqual(query.values, ["manager-1"]);
});
