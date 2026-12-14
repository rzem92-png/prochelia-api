import test from "node:test";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { handleOrganizationRoute, resolveTenantContext } from "../src/tenant-context.js";
import { handleDemoIntervenantCreate } from "../src/intervenant-provisioning.js";

const canonicalOrganizations = [
  "id", "slug", "name", "legal_name", "country_code", "status",
  "created_by_user_id", "creation_key", "created_at", "updated_at"
];
const canonicalMemberships = [
  "id", "organization_id", "user_id", "role", "status", "created_at", "updated_at"
];
const legacyOrganizations = [
  "id", "legal_name", "display_name", "country_code", "status",
  "created_by_user_id", "created_at", "updated_at"
];
const legacyMemberships = [
  "id", "organization_id", "user_id", "role", "status",
  "invited_by_user_id", "created_at", "activated_at", "revoked_at"
];

function fakeDb(rows = [], options = {}) {
  const calls = [];
  const batches = [];
  const orgColumns = options.legacy ? legacyOrganizations : canonicalOrganizations;
  const membershipColumns = options.legacy ? legacyMemberships : canonicalMemberships;
  const tables = ["organizations", "organization_memberships", "idempotency_records", "organization_resource_links"];
  if (options.creationRequests) tables.push("organization_creation_requests");
  return {
    calls,
    batches,
    prepare(sql) {
      const call = { sql, values: [] };
      calls.push(call);
      return {
        get sql() { return call.sql; },
        get values() { return call.values; },
        bind(...values) { call.values = values; return this; },
        async run() { return { success: true, meta: { changes: 1 } }; },
        async all() {
          if (sql.includes("sqlite_master")) return { results: tables.map(name => ({ name })) };
          if (sql === "PRAGMA table_info(organizations)") return { results: orgColumns.map(name => ({ name })) };
          if (sql === "PRAGMA table_info(organization_memberships)") return { results: membershipColumns.map(name => ({ name })) };
          if (sql.includes("FROM organization_memberships")) return { results: rows };
          return { results: [] };
        },
        async first() {
          if (sql.includes("RETURNING request_count")) return { request_count: 1 };
          if (sql.includes("organization_creation_requests")) return options.priorRequest || null;
          if (sql.includes("FROM idempotency_records")) return options.priorProvisioning || null;
          if (sql.includes("FROM organizations o") && sql.includes("WHERE o.id = ?")) {
            if (options.createdOrganization) return options.createdOrganization;
            return null;
          }
          return null;
        }
      };
    },
    async batch(statements) {
      batches.push(statements.map(statement => ({ sql: statement.sql, values: statement.values })));
      return [];
    }
  };
}
const auth = { user: { id: "user-a", role: "client" } };

test("tenant resolver derives scope from active membership, never from caller role", async () => {
  const DB = fakeDb([{ id: "org-a", slug: "org-a", name: "Org A", country_code: "FR", role: "MEMBER" }]);
  const result = await resolveTenantContext(new Request("https://api.test/api/tenant/context"), { DB }, auth);
  assert.equal(result.ok, true);
  assert.deepEqual(result.tenant, { id: "org-a", slug: "org-a", name: "Org A", country_code: "FR", role: "MEMBER" });
  const membershipQuery = DB.calls.find(call => call.sql.includes("FROM organization_memberships"));
  assert.deepEqual(membershipQuery.values, ["user-a"]);
  assert.match(membershipQuery.sql, /m\.user_id = \?/);
  assert.match(membershipQuery.sql, /UPPER\(m\.status\) = 'ACTIVE'/);
});

test("tenant resolver requires explicit selection for users in multiple organizations", async () => {
  const DB = fakeDb([
    { id: "org-a", slug: "org-a", name: "Org A", country_code: "FR", role: "MEMBER" },
    { id: "org-b", slug: "org-b", name: "Org B", country_code: "FR", role: "ADMIN" }
  ]);
  const result = await resolveTenantContext(new Request("https://api.test/api/tenant/context"), { DB }, auth);
  assert.equal(result.ok, false);
  assert.equal(result.response.status, 409);
  assert.equal((await result.response.json()).error, "TENANT_SELECTION_REQUIRED");
});

test("tenant resolver rejects cross-tenant selection even if caller supplies organization header", async () => {
  const DB = fakeDb([{ id: "org-a", slug: "org-a", name: "Org A", country_code: "FR", role: "MEMBER" }]);
  const request = new Request("https://api.test/api/tenant/context", { headers: { "x-belybuz-organization-id": "org-b" } });
  const result = await resolveTenantContext(request, { DB }, auth);
  assert.equal(result.ok, false);
  assert.equal(result.response.status, 403);
  assert.equal((await result.response.json()).error, "TENANT_ACCESS_DENIED");
});

test("tenant resolver denies users without active memberships", async () => {
  const DB = fakeDb([]);
  const result = await resolveTenantContext(new Request("https://api.test/api/tenant/context"), { DB }, auth);
  assert.equal(result.ok, false);
  assert.equal(result.response.status, 403);
  assert.equal((await result.response.json()).error, "TENANT_MEMBERSHIP_REQUIRED");
});

test("legacy organization schema resolves lowercase active memberships and derives a stable slug", async () => {
  const DB = fakeDb([{
    id: "legacy-org-1", slug: "org-legacyorg1", name: "Clinique Exemple",
    country_code: "FR", role: "PROVIDER"
  }], { legacy: true });
  const result = await resolveTenantContext(new Request("https://api.test/api/tenant/context"), { DB }, auth);
  assert.equal(result.ok, true);
  assert.deepEqual(result.tenant, {
    id: "legacy-org-1", slug: "org-legacyorg1", name: "Clinique Exemple",
    country_code: "FR", role: "PROVIDER"
  });
  const query = DB.calls.find(call => call.sql.includes("FROM organization_memberships"));
  assert.match(query.sql, /o\.display_name AS name/);
  assert.match(query.sql, /lower\(replace\(o\.id, '-', ''\)\)/);
  assert.match(query.sql, /UPPER\(o\.status\) = 'ACTIVE'/);
});

test("fictitious Preview manager account resolves the legacy organization membership", async () => {
  const DB = fakeDb([{
    id: "demo-org-a", slug: "org-demoorga", name: "BELYBUZ Démo",
    country_code: "FR", role: "MANAGER"
  }], { legacy: true });
  const managerAuth = { user: { id: "demo-manager-001", role: "gerante" } };
  const result = await resolveTenantContext(
    new Request("https://api.test/api/tenant/context"),
    { DB },
    managerAuth
  );
  assert.equal(result.ok, true);
  assert.equal(result.tenant.id, "demo-org-a");
  assert.equal(result.tenant.role, "MANAGER");
  assert.deepEqual(
    DB.calls.find(call => call.sql.includes("FROM organization_memberships")).values,
    ["demo-manager-001"]
  );
});

test("fictitious intervenant account resolves PROVIDER membership but cannot select another tenant", async () => {
  const DB = fakeDb([{
    id: "demo-org-a", slug: "org-demoorga", name: "BELYBUZ Démo",
    country_code: "FR", role: "PROVIDER"
  }], { legacy: true });
  const providerAuth = { user: { id: "demo-provider-001", role: "intervenant" } };
  const allowed = await resolveTenantContext(
    new Request("https://api.test/api/tenant/context"),
    { DB },
    providerAuth
  );
  assert.equal(allowed.ok, true);
  assert.equal(allowed.tenant.role, "PROVIDER");

  const denied = await resolveTenantContext(
    new Request("https://api.test/api/tenant/context", {
      headers: { "x-belybuz-organization-id": "demo-org-b" }
    }),
    { DB },
    providerAuth
  );
  assert.equal(denied.ok, false);
  assert.equal(denied.response.status, 403);
  assert.equal((await denied.response.json()).error, "TENANT_ACCESS_DENIED");
});

test("organization directory rejects anonymous users before querying membership data", async () => {
  const DB = fakeDb();
  const response = await handleOrganizationRoute(new Request("https://api.test/api/organizations"), { DB }, async () => null);
  assert.equal(response.status, 401);
  assert.equal(DB.calls.length, 0);
});

test("organization POST cannot be used by a non-platform-manager", async () => {
  const DB = fakeDb();
  const response = await handleOrganizationRoute(
    new Request("https://api.test/api/organizations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Org", slug: "org-a", idempotency_key: "k" })
    }),
    { DB },
    async () => auth
  );
  assert.equal(response.status, 403);
});

test("tenant route methods are explicit and fail closed", async () => {
  const DB = fakeDb();
  const response = await handleOrganizationRoute(
    new Request("https://api.test/api/tenant/context", { method: "POST" }),
    { DB },
    async () => auth
  );
  assert.equal(response.status, 405);
});

test("organization directory lists only the authenticated user's active memberships", async () => {
  const DB = fakeDb([{
    id: "org-a", slug: "org-a", display_name: "Org A",
    legal_name: null, country_code: "FR", status: "ACTIVE", role: "OWNER"
  }]);
  const response = await handleOrganizationRoute(new Request("https://api.test/api/organizations"), { DB }, async () => auth);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.total, 1);
  assert.equal(body.organizations[0].id, "org-a");
  const query = DB.calls.find(call => call.sql.includes("FROM organization_memberships"));
  assert.deepEqual(query.values, ["user-a"]);
});

test("tenant context endpoint returns a verified membership-derived tenant", async () => {
  const DB = fakeDb([{ id: "org-a", slug: "org-a", name: "Org A", country_code: "FR", role: "OWNER" }]);
  const response = await handleOrganizationRoute(new Request("https://api.test/api/tenant/context"), { DB }, async () => auth);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).tenant.id, "org-a");
});

test("organization creation fails closed until the idempotency migration exists", async () => {
  const DB = fakeDb();
  const response = await handleOrganizationRoute(
    new Request("https://api.test/api/organizations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ display_name: "Atelier Bleu", idempotency_key: "create-1" })
    }),
    { DB },
    async () => ({ user: { id: "manager-1", role: "gerante" } })
  );
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "ORGANIZATION_CREATION_IDEMPOTENCY_SCHEMA_REQUIRED");
  assert.equal(DB.batches.length, 0);
});

test("platform manager creates organization and OWNER membership atomically with canonical schema", async () => {
  const DB = fakeDb([], {
    creationRequests: true,
    createdOrganization: {
      id: "org-new", slug: "atelier-bleu", display_name: "Atelier Bleu",
      legal_name: "Atelier Bleu SAS", country_code: "FR", status: "ACTIVE"
    }
  });
  const request = new Request("https://api.test/api/organizations", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      display_name: "Atelier Bleu", legal_name: "Atelier Bleu SAS",
      country_code: "FR", idempotency_key: "create-tenant-001"
    })
  });
  const response = await handleOrganizationRoute(request, { DB }, async () => ({ user: { id: "manager-1", role: "gerante" } }));
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.organization.slug, "atelier-bleu");
  assert.equal(body.organization.display_name, "Atelier Bleu");
  assert.equal(body.membership.role, "OWNER");
  assert.equal(DB.batches.length, 1);
  assert.equal(DB.batches[0].length, 3);
  assert.match(DB.batches[0][0].sql, /organizations\(id,slug,name,legal_name,country_code,created_by_user_id,creation_key\)/);
});

test("platform manager creates organization against legacy display_name schema without assuming slug or uppercase status", async () => {
  const DB = fakeDb([], {
    legacy: true,
    creationRequests: true,
    createdOrganization: {
      id: "legacy-org-new", slug: "org-legacyorgnew", display_name: "Atelier Bleu",
      legal_name: "Atelier Bleu SAS", country_code: "FR", status: "active"
    }
  });
  const request = new Request("https://api.test/api/organizations", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      display_name: "Atelier Bleu", legal_name: "Atelier Bleu SAS",
      country_code: "FR", idempotency_key: "legacy-create-001"
    })
  });
  const response = await handleOrganizationRoute(request, { DB }, async () => ({ user: { id: "manager-1", role: "gerante" } }));
  assert.equal(response.status, 201);
  assert.equal((await response.json()).organization.display_name, "Atelier Bleu");
  assert.equal(DB.batches.length, 1);
  assert.equal(DB.batches[0].length, 3);
  assert.match(DB.batches[0][0].sql, /organizations\(id,display_name,legal_name,country_code,created_by_user_id\)/);
  assert.doesNotMatch(DB.batches[0][0].sql, /slug|creation_key|status/);
  assert.match(DB.batches[0][1].sql, /organization_memberships\(id,organization_id,user_id,role\)/);
  assert.doesNotMatch(DB.batches[0][1].sql, /status/);
});

test("organization creation replays only the exact same idempotent request", async () => {
  const fingerprint = JSON.stringify({ name: "Atelier Bleu", legalName: null, slug: "atelier-bleu", countryCode: "FR" });
  const DB = fakeDb([], {
    creationRequests: true,
    priorRequest: { request_fingerprint: fingerprint, organization_id: "org-existing" },
    createdOrganization: {
      id: "org-existing", slug: "atelier-bleu", display_name: "Atelier Bleu",
      legal_name: null, country_code: "FR", status: "ACTIVE"
    }
  });
  const request = new Request("https://api.test/api/organizations", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ display_name: "Atelier Bleu", idempotency_key: "retry-1" })
  });
  const response = await handleOrganizationRoute(request, { DB }, async () => ({ user: { id: "manager-1", role: "gerante" } }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).idempotent_replay, true);
  assert.equal(DB.batches.length, 0);
});


test("tenant operations and journal routes initialize the consolidated schema before querying tenant tables", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const handlerStart = source.indexOf("async function handleConsolidated(request, env)");
  const handlerEnd = source.indexOf("/* ============================================================", handlerStart);
  const handler = source.slice(handlerStart, handlerEnd);
  const guard = handler.slice(handler.indexOf("const consolidatedPath"), handler.indexOf("if (consolidatedPath)"));
  assert.ok(guard.includes("'/api/ops/dashboard'"));
  assert.ok(guard.includes("'/api/journal'"));
  assert.ok(handler.includes("return tenantOperationsDashboard(request,env)"));
  assert.ok(handler.includes("return tenantJournal(request,env)"));
});


test("demo intervenant provisioning is disabled unless the Preview-only flag is enabled", async () => {
  const DB = fakeDb();
  let sessionLookups = 0;
  const response = await handleDemoIntervenantCreate(
    new Request("https://api.test/api/demo/intervenants", { method: "POST" }),
    { DB },
    async () => { sessionLookups++; return { user: { id: "manager-1", role: "gerante" } }; },
    async () => "hashed"
  );
  assert.equal(response.status, 404);
  assert.equal(sessionLookups, 0);
  assert.equal(DB.calls.length, 0);
});

test("demo intervenant provisioning requires a platform manager and an OWNER tenant membership", async () => {
  const providerDB = fakeDb([{ id: "org-a", slug: "org-a", name: "Org A", country_code: "FR", role: "OWNER" }]);
  const forbidden = await handleDemoIntervenantCreate(
    new Request("https://api.test/api/demo/intervenants", { method: "POST" }),
    { DB: providerDB, BELYBUZ_DEMO_PROVISIONING: "true" },
    async () => ({ user: { id: "user-a", role: "intervenant" } }),
    async () => "hashed"
  );
  assert.equal(forbidden.status, 403);

  const memberDB = fakeDb([{ id: "org-a", slug: "org-a", name: "Org A", country_code: "FR", role: "PROVIDER" }]);
  const tenantForbidden = await handleDemoIntervenantCreate(
    new Request("https://api.test/api/demo/intervenants", { method: "POST" }),
    { DB: memberDB, BELYBUZ_DEMO_PROVISIONING: "true" },
    async () => ({ user: { id: "manager-1", role: "gerante" } }),
    async () => "hashed"
  );
  assert.equal(tenantForbidden.status, 403);
  assert.equal((await tenantForbidden.json()).error, "TENANT_ROLE_FORBIDDEN");
});

test("demo intervenant provisioning atomically creates user, profile, tenant membership and resource link", async () => {
  const DB = fakeDb([{
    id: "demo-org-a", slug: "org-demoorga", name: "BELYBUZ Démo",
    country_code: "FR", role: "OWNER"
  }], { legacy: true });
  const request = new Request("https://api.test/api/demo/intervenants", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "idempotency-key": "demo-provider-001"
    },
    body: JSON.stringify({
      email: "intervenant.belybuz@example.invalid",
      first_name: "Intervenant",
      last_name: "Démo",
      password: "Demo-Password-2026!",
      professional_status: "Intervenant de démonstration",
      service_area: "Yvelines",
      hourly_rate: 25
    })
  });
  const response = await handleDemoIntervenantCreate(
    request,
    { DB, BELYBUZ_DEMO_PROVISIONING: "true" },
    async () => ({ user: { id: "demo-manager-001", role: "gerante" } }),
    async password => "pbkdf2-test-hash:" + password.length
  );
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.user.role, "intervenant");
  assert.equal(body.user.email, "intervenant.belybuz@example.invalid");
  assert.equal(body.intervenant.tenant_id, "demo-org-a");
  assert.equal(body.intervenant.validation_status, "pending");
  assert.equal(body.membership.role, "PROVIDER");
  assert.equal(body.membership.status, "active");
  assert.equal(Object.hasOwn(body, "password"), false);
  assert.equal(DB.batches.length, 1);
  assert.equal(DB.batches[0].length, 5);
  assert.match(DB.batches[0][0].sql, /INSERT INTO idempotency_records/);
  assert.match(DB.batches[0][1].sql, /INSERT INTO users/);
  assert.match(DB.batches[0][1].sql, /'intervenant'/);
  assert.match(DB.batches[0][2].sql, /INSERT INTO intervenants/);
  assert.match(DB.batches[0][2].sql, /tenant_id/);
  assert.match(DB.batches[0][3].sql, /'PROVIDER'/);
  assert.match(DB.batches[0][4].sql, /'intervenant'/);
  assert.equal(DB.batches[0].some(statement => statement.values.includes("Demo-Password-2026!")), false);
});

test("demo intervenant provisioning rejects real email domains and idempotency key collisions", async () => {
  const DB = fakeDb([{
    id: "demo-org-a", slug: "org-demoorga", name: "BELYBUZ Démo",
    country_code: "FR", role: "OWNER"
  }], { legacy: true });
  const makeRequest = email => new Request("https://api.test/api/demo/intervenants", {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": "demo-provider-002" },
    body: JSON.stringify({
      email, first_name: "Demo", last_name: "Provider",
      password: "Demo-Password-2026!"
    })
  });
  const realEmail = await handleDemoIntervenantCreate(
    makeRequest("provider@example.com"),
    { DB, BELYBUZ_DEMO_PROVISIONING: "true" },
    async () => ({ user: { id: "demo-manager-001", role: "gerante" } }),
    async () => "hashed"
  );
  assert.equal(realEmail.status, 400);
  assert.equal((await realEmail.json()).error, "DEMO_EMAIL_MUST_USE_INVALID_DOMAIN");

  const collisionDB = fakeDb([{
    id: "demo-org-a", slug: "org-demoorga", name: "BELYBUZ Démo",
    country_code: "FR", role: "OWNER"
  }], { legacy: true, priorProvisioning: { request_hash: "different-request", response_json: "{\"ok\":true}", status_code: 201 } });
  const collision = await handleDemoIntervenantCreate(
    makeRequest("intervenant.belybuz@example.invalid"),
    { DB: collisionDB, BELYBUZ_DEMO_PROVISIONING: "true" },
    async () => ({ user: { id: "demo-manager-001", role: "gerante" } }),
    async () => "hashed"
  );
  assert.equal(collision.status, 409);
  assert.equal((await collision.json()).error, "IDEMPOTENCY_KEY_REUSED");
  assert.equal(collisionDB.batches.length, 0);
});


test("Preview demo client provisioning creates a tenant-bound client atomically", async () => {
  const { webcrypto } = await import("node:crypto");
  globalThis.crypto ??= webcrypto;
  const worker = (await import("../src/index.js")).default;
  const batches = [];
  const organizationColumns = ["id", "legal_name", "display_name", "country_code", "status", "created_by_user_id", "created_at", "updated_at"];
  const membershipColumns = ["id", "organization_id", "user_id", "role", "status", "invited_by_user_id", "created_at", "activated_at", "revoked_at"];
  const DB = {
    prepare(sql) {
      let values = [];
      return {
        get sql() { return sql; },
        get values() { return values; },
        bind(...args) { values = args; return this; },
        async first() {
          if (sql.includes("RETURNING request_count")) return { request_count: 1 };
          if (sql.includes("FROM sessions s")) return {
            id: "demo-manager-001", role: "gerante", email: "manager@example.invalid",
            first_name: "Demo", last_name: "Manager", phone: null, status: "active",
            created_at: "2026-01-01", updated_at: "2026-01-01", session_id: "session-1"
          };
          if (sql.includes("FROM idempotency_records")) return null;
          return null;
        },
        async run() { return { success: true, meta: { changes: 1 } }; },
        async all() {
          if (sql.includes("sqlite_master")) return { results: [{ name: "organizations" }, { name: "organization_memberships" }] };
          if (sql === "PRAGMA table_info(organizations)") return { results: organizationColumns.map(name => ({ name })) };
          if (sql === "PRAGMA table_info(organization_memberships)") return { results: membershipColumns.map(name => ({ name })) };
          if (sql.includes("FROM organization_memberships m")) return { results: [{
            id: "demo-org-a", slug: "org-demoorga", name: "BELYBUZ Démo",
            country_code: "FR", organization_status: "active", role: "OWNER", membership_status: "active"
          }] };
          return { results: [] };
        }
      };
    },
    async batch(statements) {
      batches.push(statements.map(statement => ({ sql: statement.sql, values: statement.values })));
      return [];
    }
  };
  const password = "Demo-Client-Password-2026!";
  const request = new Request("https://api.test/api/demo/clients", {
    method: "POST",
    headers: {
      cookie: "prochelia_session=demo-session-token",
      "content-type": "application/json",
      "idempotency-key": "demo-client-001",
      "x-belybuz-organization-id": "demo-org-a"
    },
    body: JSON.stringify({
      email: "client.belybuz@example.invalid",
      first_name: "Client",
      last_name: "Démo",
      password,
      city: "Aubergenville",
      postal_code: "78410"
    })
  });
  const response = await worker.fetch(request, { DB, BELYBUZ_DEMO_PROVISIONING: "true" });
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.user.role, "client");
  assert.equal(body.user.email, "client.belybuz@example.invalid");
  assert.equal(body.client.tenant_id, "demo-org-a");
  assert.equal(body.membership.role, "CLIENT");
  assert.equal(body.membership.status, "active");
  assert.equal(batches.length, 1);
  assert.equal(batches[0].length, 5);
  assert.match(batches[0][2].sql, /INSERT INTO clients/);
  assert.match(batches[0][2].sql, /tenant_id/);
  assert.match(batches[0][3].sql, /'CLIENT'/);
  assert.match(batches[0][4].sql, /'client'/);
  assert.equal(batches[0].some(statement => statement.values.includes(password)), false);
});

test("demo intervenant provisioning preserves availability errors as 503 and exposes safe classification", async () => {
  const calls = [];
  const DB = {
    prepare(sql) {
      const statement = {
        sql, values: [],
        bind(...values) { this.values = values; return this; },
        async all() {
          if (sql.includes("sqlite_master")) {
            return { results: [
              { name: "organizations" },
              { name: "organization_memberships" },
              { name: "organization_creation_requests" }
            ] };
          }
          if (sql === "PRAGMA table_info(organizations)") {
            return { results: ["id","display_name","country_code","status","created_by_user_id"].map(name => ({ name })) };
          }
          if (sql === "PRAGMA table_info(organization_memberships)") {
            return { results: ["id","organization_id","user_id","role","status"].map(name => ({ name })) };
          }
          if (sql.includes("FROM organization_memberships")) {
            return { results: [{ id:"org-demo",slug:"org-demo",name:"BELYBUZ Démo",country_code:"FR",role:"MANAGER" }] };
          }
          return { results: [] };
        },
        async first() {
          if (sql.includes("FROM idempotency_records")) return null;
          return null;
        }
      };
      return statement;
    },
    async batch(statements) {
      calls.push(statements);
      throw new Error("no such column: intervenants.tenant_id");
    }
  };
  const request = new Request("https://api.test/api/demo/intervenants", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "idempotency-key": "demo-provider-schema-failure",
      "x-belybuz-organization-id": "org-demo"
    },
    body: JSON.stringify({
      email: "intervenant.fixture@example.invalid",
      first_name: "Intervenant",
      last_name: "Test",
      password: "A-Long-Preview-Only-Password",
      professional_status: "Intervenant démo",
      service_area: "Yvelines",
      hourly_rate: 25
    })
  });
  const response = await handleDemoIntervenantCreate(
    request,
    { BELYBUZ_DEMO_PROVISIONING: "true", DB },
    async () => ({ user: { id: "manager-demo", role: "gerante" } }),
    async () => "hashed-password"
  );
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "DEMO_INTERVENANT_SCHEMA_UNAVAILABLE");
  assert.equal(calls.length, 1);
});


test("organization creation rejects an oversized streamed body without Content-Length", async () => {
  const DB = fakeDb([], { creationRequests: true });
  const request = new Request("https://api.test/api/organizations", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "x".repeat(8193)
  });
  const response = await handleOrganizationRoute(
    request,
    { DB },
    async () => ({ user: { id: "manager-1", role: "gerante" } })
  );
  assert.equal(response.status, 413);
  assert.equal((await response.json()).error, "BODY_TOO_LARGE");
  assert.equal(DB.batches.length, 0);
});

test("organization creation rejects a declared oversized body before parsing", async () => {
  const DB = fakeDb([], { creationRequests: true });
  const request = new Request("https://api.test/api/organizations", {
    method: "POST",
    headers: { "content-type": "application/json", "content-length": "9000" },
    body: "{}"
  });
  const response = await handleOrganizationRoute(
    request,
    { DB },
    async () => ({ user: { id: "manager-1", role: "gerante" } })
  );
  assert.equal(response.status, 413);
  assert.equal((await response.json()).error, "BODY_TOO_LARGE");
  assert.equal(DB.batches.length, 0);
});
