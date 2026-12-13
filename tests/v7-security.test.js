import test from "node:test";
import assert from "node:assert/strict";
import { handleV7Route } from "../src/v7-routes.js";
import { directoryList, tenantMissionList, tenantMissionDetail } from "../src/index.js";
import worker from "../src/index.js";

const post = (path, body) => new Request("https://example.test" + path, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body ?? {})
});

test("permission route rejects unauthenticated caller", async () => {
  const response = await handleV7Route(
    post("/api/v7/check/permissions", { role: "gerante", permissions: { anything: true } }),
    {},
    "/api/v7/check/permissions",
    null
  );
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "UNAUTHENTICATED");
});

test("permission route ignores caller-supplied role and permission map", async () => {
  const response = await handleV7Route(
    post("/api/v7/check/permissions", { role: "gerante", permissions: { delete_users: true } }),
    {},
    "/api/v7/check/permissions",
    { user: { id: "client-1", role: "client" } }
  );
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "FORBIDDEN");
});

test("permission route uses manager role from authenticated session", async () => {
  const response = await handleV7Route(
    post("/api/v7/check/permissions", { role: "client", permissions: { delete_users: false }, permission: "delete_users" }),
    {},
    "/api/v7/check/permissions",
    { user: { id: "manager-1", role: "gerante" } }
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.role, "gerante");
});

test("audit route rejects unauthenticated caller", async () => {
  const response = await handleV7Route(
    post("/api/v7/security/audit", { action: "TEST", actorId: "forged", actorRole: "gerante" }),
    {},
    "/api/v7/security/audit",
    null
  );
  assert.equal(response.status, 401);
});

test("audit route rejects non-manager session", async () => {
  const response = await handleV7Route(
    post("/api/v7/security/audit", { action: "TEST", actorId: "forged", actorRole: "gerante" }),
    {},
    "/api/v7/security/audit",
    { user: { id: "client-1", role: "client" } }
  );
  assert.equal(response.status, 403);
});

test("audit actor is taken from authenticated session, not request body", async () => {
  const response = await handleV7Route(
    post("/api/v7/security/audit", { action: "TEST_ACTION", actorId: "forged", actorRole: "admin" }),
    {},
    "/api/v7/security/audit",
    { user: { id: "manager-real", role: "gerante" } }
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.audit.actorId, "manager-real");
  assert.equal(body.audit.actorRole, "gerante");
});


test("directory listing rejects anonymous and non-manager callers before database reads", async () => {
  const requests=[];
  const env={DB:{prepare(sql){requests.push(sql);return {bind(){return this;},async all(){return {results:[]};}};}}};
  const unauth=await directoryList(new Request("https://example.test/api/clients"),env,"clients",async()=>null);
  assert.equal(unauth.status,401);
  const denied=await directoryList(new Request("https://example.test/api/clients"),env,"clients",async()=>({user:{id:"client-1",role:"client"}}));
  assert.equal(denied.status,403);
  assert.equal(requests.length,0);
});

test("directory listing validates offsets and returns a bounded pagination contract", async () => {
  const rows=Array.from({length:101},(_,i)=>({id:"client-"+i}));
  let boundValues;
  const env={DB:{prepare(){return {bind(...values){boundValues=values;return this;},async all(){return {results:rows};}};}}};
  const invalid=await directoryList(new Request("https://example.test/api/clients?offset=not-a-number"),env,"clients",async()=>({user:{id:"manager",role:"gerante"}}));
  assert.equal(invalid.status,400);
  const response=await directoryList(new Request("https://example.test/api/clients"),env,"clients",async()=>({user:{id:"manager",role:"gerante"}}));
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.items.length,100);
  assert.equal(body.has_more,true);
  assert.equal(body.next_offset,100);
  assert.deepEqual(boundValues,[101,0]);
  const large=await directoryList(new Request("https://example.test/api/clients?offset=50001"),env,"clients",async()=>({user:{id:"manager",role:"gerante"}}));
  assert.equal(large.status,200);
  assert.deepEqual(boundValues,[101,50001]);
});

test("intervenant directory returns the deterministic final-page contract", async () => {
  let query;
  const env={DB:{prepare(sql){query=sql;return {bind(){return this;},async all(){return {results:[{id:"provider-1"}]};}};}}};
  const response=await directoryList(new Request("https://example.test/api/intervenants"),env,"intervenants",async()=>({user:{id:"manager",role:"gerante"}}));
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.items[0].id,"provider-1");
  assert.equal(body.has_more,false);
  assert.equal(body.next_offset,null);
  assert.match(query,/FROM intervenants i JOIN users u/);
});


function complaintSessionDb(role) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        async run() {
          calls.push({sql, values:[]});
          return {meta:{changes:1}};
        },
        bind(...values) {
          return {
            async first() {
              if (sql.includes("FROM sessions s")) {
                return {
                  id:"user-1", role, email:"test@example.invalid",
                  first_name:"Test", last_name:"User", phone:null,
                  status:"active", created_at:"2026-01-01T00:00:00.000Z",
                  updated_at:"2026-01-01T00:00:00.000Z", session_id:"session-1"
                };
              }
              return null;
            },
            async run() {
              calls.push({sql, values});
              return {meta:{changes:1}};
            },
            async all() { return {results:[]}; }
          };
        }
      };
    }
  };
}

test("complaint creation fails closed for a client before any complaint insert", async () => {
  const DB = complaintSessionDb("client");
  const response = await worker.fetch(new Request("https://example.test/api/complaints", {
    method:"POST",
    headers:{
      "content-type":"application/json",
      cookie:"prochelia_session=belybuz-test-session"
    },
    body:JSON.stringify({
      category:"reclamation_client",
      client_id:"another-client",
      company_id:"another-company",
      mission_id:"another-tenant-mission"
    })
  }), {DB});
  assert.equal(response.status,403);
  assert.equal((await response.json()).error,"RESOURCE_OWNERSHIP_REQUIRED");
  assert.equal(DB.calls.some(x=>/INSERT INTO complaints/i.test(x.sql)),false);
});

test("complaint creation fails closed for a company before any complaint insert", async () => {
  const DB = complaintSessionDb("entreprise");
  const response = await worker.fetch(new Request("https://example.test/api/complaints", {
    method:"POST",
    headers:{
      "content-type":"application/json",
      cookie:"prochelia_session=belybuz-test-session"
    },
    body:JSON.stringify({
      category:"reclamation_client",
      client_id:"foreign-client",
      company_id:"foreign-company",
      mission_id:"foreign-tenant-mission"
    })
  }), {DB});
  assert.equal(response.status,403);
  assert.equal((await response.json()).error,"RESOURCE_OWNERSHIP_REQUIRED");
  assert.equal(DB.calls.some(x=>/INSERT INTO complaints/i.test(x.sql)),false);
});


function tenantDirectoryDb(membershipRows, businessRows = []) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      const call = {sql, values:[]};
      const query = {
        bind(...values) { call.values = values; return query; },
        async all() {
          calls.push(call);
          if (sql.includes("sqlite_master")) return {results:[{name:"organizations"},{name:"organization_memberships"}]};
          if (sql.includes("FROM organization_memberships")) return {results:membershipRows};
          if (sql.includes("FROM clients c") || sql.includes("FROM intervenants i") || sql.includes("FROM missions m")) return {results:businessRows};
          throw new Error("Unexpected tenant directory SQL: " + sql);
        },
        async first() {
          calls.push(call);
          if (sql.includes("FROM missions m")) return businessRows[0] || null;
          throw new Error("Unexpected tenant directory SQL: " + sql);
        }
      };
      return query;
    }
  };
}

test("tenant-scoped client directory filters SQL by membership-derived tenant before returning rows", async () => {
  const DB = tenantDirectoryDb([{id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:"OWNER"}],[{id:"client-a"}]);
  const request = new Request("https://example.test/api/clients", {headers:{"x-belybuz-organization-id":"org-a"}});
  const response = await directoryList(request,{DB},"clients",async()=>({user:{id:"manager",role:"gerante"}}));
  assert.equal(response.status,200);
  const body = await response.json();
  assert.equal(body.tenant_id,"org-a");
  assert.equal(body.items[0].id,"client-a");
  const business = DB.calls.find(x=>x.sql.includes("FROM clients c"));
  assert.match(business.sql,/WHERE c\.tenant_id = \?/);
  assert.deepEqual(business.values,["org-a",101,0]);
});

test("tenant-scoped intervenant directory filters SQL by membership-derived tenant", async () => {
  const DB = tenantDirectoryDb([{id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:"MANAGER"}],[{id:"provider-a"}]);
  const request = new Request("https://example.test/api/intervenants", {headers:{"x-belybuz-organization-id":"org-a"}});
  const response = await directoryList(request,{DB},"intervenants",async()=>({user:{id:"manager",role:"gerante"}}));
  assert.equal(response.status,200);
  assert.equal((await response.json()).items[0].id,"provider-a");
  const business = DB.calls.find(x=>x.sql.includes("FROM intervenants i"));
  assert.match(business.sql,/WHERE i\.tenant_id = \?/);
  assert.deepEqual(business.values,["org-a",101,0]);
});

test("tenant-scoped directory rejects a forged organization before querying business data", async () => {
  const DB = tenantDirectoryDb([{id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:"OWNER"}]);
  const request = new Request("https://example.test/api/clients", {headers:{"x-belybuz-organization-id":"org-b"}});
  const response = await directoryList(request,{DB},"clients",async()=>({user:{id:"manager",role:"gerante"}}));
  assert.equal(response.status,403);
  assert.equal((await response.json()).error,"TENANT_ACCESS_DENIED");
  assert.equal(DB.calls.some(x=>x.sql.includes("FROM clients c")),false);
});

test("tenant-scoped directory denies roles without directory permission", async () => {
  const DB = tenantDirectoryDb([{id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:"MEMBER"}]);
  const request = new Request("https://example.test/api/clients", {headers:{"x-belybuz-organization-id":"org-a"}});
  const response = await directoryList(request,{DB},"clients",async()=>({user:{id:"member",role:"client"}}));
  assert.equal(response.status,403);
  assert.equal((await response.json()).error,"ORGANIZATION_PERMISSION_DENIED");
  assert.equal(DB.calls.some(x=>x.sql.includes("FROM clients c")),false);
});

test("tenant mission list filters every row by the verified organization", async () => {
  const DB = tenantDirectoryDb([{id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:"OWNER"}],[{id:"mission-a",prestation_name:"Aide"}]);
  const request = new Request("https://example.test/api/missions?offset=0",{headers:{"x-belybuz-organization-id":"org-a"}});
  const response = await tenantMissionList(request,{DB},async()=>({user:{id:"manager",role:"gerante"}}));
  assert.equal(response.status,200);
  const body = await response.json();
  assert.equal(body.tenant_id,"org-a");
  assert.equal(body.items[0].id,"mission-a");
  const query = DB.calls.find(x=>x.sql.includes("FROM missions m"));
  assert.match(query.sql,/WHERE m\.tenant_id = \?/);
  assert.deepEqual(query.values,["org-a",101,0]);
});

test("tenant mission detail filters by both verified organization and mission id", async () => {
  const DB = tenantDirectoryDb([{id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:"MANAGER"}],[{id:"mission-a"}]);
  const request = new Request("https://example.test/api/missions/mission-a",{headers:{"x-belybuz-organization-id":"org-a"}});
  const response = await tenantMissionDetail(request,{DB},"mission-a",async()=>({user:{id:"manager",role:"gerante"}}));
  assert.equal(response.status,200);
  assert.equal((await response.json()).item.id,"mission-a");
  const query = DB.calls.find(x=>x.sql.includes("FROM missions m"));
  assert.match(query.sql,/WHERE m\.tenant_id = \? AND m\.id = \?/);
  assert.deepEqual(query.values,["org-a","mission-a"]);
});

test("tenant mission detail hides a foreign organization mission as not found", async () => {
  const DB = tenantDirectoryDb([{id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:"OWNER"}],[]);
  const request = new Request("https://example.test/api/missions/mission-b",{headers:{"x-belybuz-organization-id":"org-a"}});
  const response = await tenantMissionDetail(request,{DB},"mission-b",async()=>({user:{id:"manager",role:"gerante"}}));
  assert.equal(response.status,404);
  assert.equal((await response.json()).error,"MISSION_NOT_FOUND");
});

test("tenant-scoped business API requests fail closed before rate limiting or any D1 access", async () => {
  for (const path of ["/api/nexus-supra/status", "/api/missions", "/api/finance/summary", "/api/ops/case/execute"]) {
    let reads = 0;
    const DB = { prepare() { reads += 1; throw new Error("D1 must not be touched"); } };
    const response = await worker.fetch(new Request("https://example.test" + path, {
      method: path === "/api/missions" ? "POST" : "GET",
      headers: { "x-belybuz-organization-id": "org-a" }
    }), { DB });
    assert.equal(response.status, 503, path);
    assert.equal((await response.json()).error, "TENANT_DATA_SCOPE_UNAVAILABLE", path);
    assert.equal(reads, 0, path);
  }
});

test("tenant context endpoint is exempt from the business-data tenant gate", async () => {
  const DB = { prepare() { throw new Error("No session cookie means no membership lookup should occur"); } };
  const response = await worker.fetch(new Request("https://example.test/api/tenant/context", {
    headers: { "x-belybuz-organization-id": "org-a" }
  }), { DB });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "UNAUTHENTICATED");
});
