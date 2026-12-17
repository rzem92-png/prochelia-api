import test from "node:test";
import assert from "node:assert/strict";
import { handleOrganizationRoute, resolveTenantContext } from "../src/tenant-context.js";

function fakeDb(rows = [], { legacySchema = false } = {}) {
  const calls = [];
  const definitions = legacySchema ? [
    { name: "organizations", sql: "CREATE TABLE organizations (id TEXT PRIMARY KEY, legal_name TEXT, display_name TEXT NOT NULL, status TEXT DEFAULT 'active')" },
    { name: "organization_memberships", sql: "CREATE TABLE organization_memberships (id TEXT PRIMARY KEY, organization_id TEXT, user_id TEXT, role TEXT CHECK(role IN ('OWNER','MANAGER','FINANCE','SUPPORT','CLIENT','PROVIDER')), status TEXT DEFAULT 'active' CHECK(status IN ('active','suspended','revoked')))" }
  ] : [
    { name: "organizations", sql: "CREATE TABLE organizations (id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, creation_key TEXT NOT NULL, status TEXT CHECK(status IN ('ACTIVE','SUSPENDED','ARCHIVED')))" },
    { name: "organization_memberships", sql: "CREATE TABLE organization_memberships (id TEXT PRIMARY KEY, organization_id TEXT, user_id TEXT, role TEXT CHECK(role IN ('OWNER','ADMIN','MANAGER','MEMBER','FINANCE','READ_ONLY','CLIENT','INTERVENANT','ENTREPRISE')), status TEXT CHECK(status IN ('ACTIVE','SUSPENDED','REVOKED')))" }
  ];
  return {
    calls,
    prepare(sql) {
      calls.push({sql, values:[]});
      const call = calls[calls.length - 1];
      return {
        bind(...values) { call.values = values; return this; },
        async all() { return {results: sql.includes("sqlite_master") ? definitions : rows}; },
        async first() { return null; }
      };
    },
    async batch(statements) { calls.push({batch: statements.length}); return []; }
  };
}
const auth = {user:{id:"user-a",role:"client"}};

test("tenant resolver derives scope from active membership, never from caller role", async () => {
  const DB = fakeDb([{id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:"MEMBER"}]);
  const result = await resolveTenantContext(new Request("https://api.test/api/tenant/context"), {DB}, auth);
  assert.equal(result.ok,true);
  assert.deepEqual(result.tenant,{id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:"MEMBER"});
  assert.deepEqual(DB.calls[1].values,["user-a"]);
  assert.match(DB.calls[1].sql,/m\.user_id = \?/);
});

test("tenant resolver requires explicit selection for users in multiple organizations", async () => {
  const DB = fakeDb([
    {id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:"MEMBER"},
    {id:"org-b",slug:"org-b",name:"Org B",country_code:"FR",role:"ADMIN"}
  ]);
  const result = await resolveTenantContext(new Request("https://api.test/api/tenant/context"), {DB}, auth);
  assert.equal(result.ok,false);
  assert.equal(result.response.status,409);
  assert.equal((await result.response.json()).error,"TENANT_SELECTION_REQUIRED");
});

test("tenant resolver rejects cross-tenant selection even if caller supplies organization header", async () => {
  const DB = fakeDb([{id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:"MEMBER"}]);
  const request = new Request("https://api.test/api/tenant/context",{headers:{"x-belybuz-organization-id":"org-b"}});
  const result = await resolveTenantContext(request,{DB},auth);
  assert.equal(result.ok,false);
  assert.equal(result.response.status,403);
  assert.equal((await result.response.json()).error,"TENANT_ACCESS_DENIED");
});

test("tenant resolver denies users without active memberships", async () => {
  const DB = fakeDb([]);
  const result = await resolveTenantContext(new Request("https://api.test/api/tenant/context"),{DB},auth);
  assert.equal(result.ok,false);
  assert.equal(result.response.status,403);
  assert.equal((await result.response.json()).error,"TENANT_MEMBERSHIP_REQUIRED");
});

test("organization directory rejects anonymous users before querying membership data", async () => {
  const DB = fakeDb();
  const response = await handleOrganizationRoute(new Request("https://api.test/api/organizations"),{DB},async()=>null);
  assert.equal(response.status,401);
  assert.equal(DB.calls.length,0); // authentication is checked before schema or membership reads
});

test("organization POST cannot be used by a non-platform-manager", async () => {
  const DB = fakeDb();
  const response = await handleOrganizationRoute(new Request("https://api.test/api/organizations",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name:"Org",slug:"org-a",idempotency_key:"k"})}),{DB},async()=>auth);
  assert.equal(response.status,403);
});

test("tenant route methods are explicit and fail closed", async () => {
  const DB = fakeDb();
  const response = await handleOrganizationRoute(new Request("https://api.test/api/tenant/context",{method:"POST"}),{DB},async()=>auth);
  assert.equal(response.status,405);
});

test("organization directory lists only the authenticated user's active memberships", async () => {
  const DB = fakeDb([{id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",status:"ACTIVE",role:"OWNER"}]);
  const response = await handleOrganizationRoute(new Request("https://api.test/api/organizations"),{DB},async()=>auth);
  assert.equal(response.status,200);
  const body = await response.json();
  assert.equal(body.total,1);
  assert.equal(body.organizations[0].id,"org-a");
  assert.deepEqual(DB.calls[1].values,["user-a"]);
});

test("tenant context endpoint returns a verified membership-derived tenant", async () => {
  const DB = fakeDb([{id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:"OWNER"}]);
  const response = await handleOrganizationRoute(new Request("https://api.test/api/tenant/context"),{DB},async()=>auth);
  assert.equal(response.status,200);
  assert.equal((await response.json()).tenant.id,"org-a");
});

test("platform manager creates an organization and OWNER membership atomically from the UI contract", async () => {
  const batches = [];
  const DB = {
    prepare(sql) {
      return {
        bind(...values) { this.values = values; this.sql = sql; return this; },
        async all() { return {results: [
          { name: "organizations", sql: "CREATE TABLE organizations (slug TEXT NOT NULL, name TEXT NOT NULL, creation_key TEXT NOT NULL, status CHECK(status IN ('ACTIVE','SUSPENDED','ARCHIVED')))" },
          { name: "organization_memberships", sql: "CREATE TABLE organization_memberships (role CHECK(role IN ('OWNER','ADMIN','MANAGER','MEMBER','FINANCE','READ_ONLY','CLIENT','INTERVENANT','ENTREPRISE')), status CHECK(status IN ('ACTIVE','SUSPENDED','REVOKED')))" }
        ]}; },
        async first() {
          if (sql.includes("created_by_user_id") && sql.includes("creation_key")) return null;
          if (sql.includes("name AS display_name")) return {
            id:"org-new",slug:"atelier-bleu",display_name:"Atelier Bleu",
            legal_name:"Atelier Bleu SAS",country_code:"FR",status:"ACTIVE"
          };
          return null;
        }
      };
    },
    async batch(statements) { batches.push(statements); return []; }
  };
  const request = new Request("https://api.test/api/organizations",{
    method:"POST",
    headers:{"content-type":"application/json"},
    body:JSON.stringify({
      display_name:"Atelier Bleu",
      legal_name:"Atelier Bleu SAS",
      country_code:"FR",
      idempotency_key:"create-tenant-001"
    })
  });
  const response = await handleOrganizationRoute(request,{DB},async()=>({user:{id:"manager-1",role:"gerante"}}));
  assert.equal(response.status,201);
  const body = await response.json();
  assert.equal(body.organization.slug,"atelier-bleu");
  assert.equal(body.organization.display_name,"Atelier Bleu");
  assert.equal(body.membership.role,"OWNER");
  assert.equal(batches.length,1);
  assert.equal(batches[0].length,2);
});


test("tenant resolver fails closed when legacy organization tables have incompatible columns, roles or status literals", async () => {
  const DB = fakeDb([{ id: "org-legacy", role: "OWNER" }], { legacySchema: true });
  const result = await resolveTenantContext(
    new Request("https://api.test/api/tenant/context"),
    { DB },
    auth
  );
  assert.equal(result.ok, false);
  assert.equal(result.response.status, 503);
  assert.equal((await result.response.json()).error, "ORGANIZATION_SCHEMA_UNAVAILABLE");
  assert.equal(DB.calls.length, 1, "membership queries must not run against an incompatible schema");
});
