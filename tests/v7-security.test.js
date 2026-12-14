import test from "node:test";
import assert from "node:assert/strict";
import { handleV7Route } from "../src/v7-routes.js";
import { directoryList, tenantMissionList, tenantMissionDetail, tenantFinanceDashboard, tenantOperationsDashboard, tenantJournal, tenantCreateCase, tenantComplaintCreate, tenantCaseList, tenantComplaintList, approveOperationalCase } from "../src/index.js";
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


test("directory listing rejects anonymous users and requires organization context", async () => {
  let reads = 0;
  const env = {DB:{prepare(){reads++;throw new Error("D1 must not be queried");}}};
  const unauth = await directoryList(new Request("https://example.test/api/clients"),env,"clients",async()=>null);
  assert.equal(unauth.status,401);
  const missingTenant = await directoryList(new Request("https://example.test/api/clients"),env,"clients",async()=>({user:{id:"manager",role:"gerante"}}));
  assert.equal(missingTenant.status,409);
  assert.equal((await missingTenant.json()).error,"ORGANIZATION_CONTEXT_REQUIRED");
  assert.equal(reads,0);
});

function tenantDirectoryDb(membershipRows, businessRows = [], caseRow = null) {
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
          if (sql === "PRAGMA table_info(organizations)") return {results:["id","slug","name","legal_name","country_code","status","created_by_user_id","creation_key"].map(name=>({name}))};
          if (sql === "PRAGMA table_info(organization_memberships)") return {results:["id","organization_id","user_id","role","status"].map(name=>({name}))};
          if (sql.includes("FROM organization_memberships")) return {results:membershipRows};
          if (sql.includes("FROM clients c") || sql.includes("FROM intervenants i") || sql.includes("FROM missions m")) return {results:businessRows};
          throw new Error("Unexpected tenant directory SQL: " + sql);
        },
        async first() {
          calls.push(call);
          if (sql.includes("FROM missions m")) return businessRows[0] || null;
          if (sql.includes("FROM operational_cases")) {
            if (!caseRow) return null;
            if (!/tenant_id\s*=\s*\?/.test(sql)) return caseRow;
            return call.values[1] === caseRow.tenant_id ? caseRow : null;
          }
          throw new Error("Unexpected tenant directory SQL: " + sql);
        }
      };
      return query;
    }
  };
}

test("tenant client directory validates offsets and returns bounded pagination", async () => {
  const rows = Array.from({length:101},(_,i)=>({id:"client-"+i}));
  const DB = tenantDirectoryDb([{id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:"OWNER"}],rows);
  const headers = {"x-belybuz-organization-id":"org-a"};
  const invalid = await directoryList(new Request("https://example.test/api/clients?offset=not-a-number",{headers}),{DB},"clients",async()=>({user:{id:"manager",role:"gerante"}}));
  assert.equal(invalid.status,400);
  const response = await directoryList(new Request("https://example.test/api/clients",{headers}),{DB},"clients",async()=>({user:{id:"manager",role:"gerante"}}));
  assert.equal(response.status,200);
  const body = await response.json();
  assert.equal(body.items.length,100);
  assert.equal(body.has_more,true);
  assert.equal(body.next_offset,100);
  const query = DB.calls.filter(x=>x.sql.includes("FROM clients c")).at(-1);
  assert.deepEqual(query.values,["org-a",101,0]);
  const large = await directoryList(new Request("https://example.test/api/clients?offset=50001",{headers}),{DB},"clients",async()=>({user:{id:"manager",role:"gerante"}}));
  assert.equal(large.status,200);
  const largeQuery = DB.calls.filter(x=>x.sql.includes("FROM clients c")).at(-1);
  assert.deepEqual(largeQuery.values,["org-a",101,50001]);
});

test("intervenant directory returns deterministic final-page contract only in a selected organization", async () => {
  const DB = tenantDirectoryDb([{id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:"OWNER"}],[{id:"provider-1"}]);
  const response = await directoryList(new Request("https://example.test/api/intervenants",{headers:{"x-belybuz-organization-id":"org-a"}}),{DB},"intervenants",async()=>({user:{id:"manager",role:"gerante"}}));
  assert.equal(response.status,200);
  const body = await response.json();
  assert.equal(body.items[0].id,"provider-1");
  assert.equal(body.has_more,false);
  assert.equal(body.next_offset,null);
  const query = DB.calls.find(x=>x.sql.includes("FROM intervenants i"));
  assert.match(query.sql,/WHERE i\.tenant_id = \?/);
  assert.deepEqual(query.values,["org-a",101,0]);
});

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
  for (const path of ["/api/nexus-supra/status", "/api/missions", "/api/finance/export", "/api/ops/case/execute"]) {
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

test("business APIs reject missing organization context before rate limiting or D1", async () => {
  for (const path of [
    "/api/ops/dashboard",
    "/api/finance/summary",
    "/api/complaints",
    "/api/nexus-supra/status",
    "/api/cases"
  ]) {
    let reads = 0;
    const DB = {prepare(){reads++;throw new Error("D1 must not be touched without tenant context");}};
    const response = await worker.fetch(new Request("https://example.test"+path,{method:"GET"}),{DB});
    assert.equal(response.status,409,path);
    assert.equal((await response.json()).error,"ORGANIZATION_CONTEXT_REQUIRED",path);
    assert.equal(reads,0,path);
  }
});

test("case and complaint writes reject missing tenant context before rate limiting or D1", async () => {
  for (const path of ["/api/cases","/api/complaints"]) {
    let reads=0;
    const DB={prepare(){reads++;throw new Error("D1 must not be touched without organization context");}};
    const response=await worker.fetch(new Request("https://example.test"+path,{
      method:"POST",
      headers:{"content-type":"application/json","origin":"https://example.test"},
      body:JSON.stringify({case_type:"litige",category:"litige"})
    }),{DB});
    assert.equal(response.status,409,path);
    assert.equal((await response.json()).error,"ORGANIZATION_CONTEXT_REQUIRED",path);
    assert.equal(reads,0,path);
  }
});

test("legacy case approval, pricing quote and catalog writes fail closed before D1", async () => {
  for (const [path,method] of [
    ["/api/cases/approve","POST"],
    ["/api/pricing/quote","POST"],
    ["/api/metiers/suggest","POST"]
  ]) {
    let reads = 0;
    const DB = { prepare() { reads += 1; throw new Error("legacy tenant route must not touch D1"); } };
    const response = await worker.fetch(new Request("https://example.test" + path, {
      method,
      headers: {
        "content-type":"application/json",
        "x-belybuz-organization-id":"org-a"
      },
      body:JSON.stringify({case_id:"case-a",base_price_cents:5000,label:"Test"})
    }), { DB });
    assert.equal(response.status,503,path);
    assert.equal((await response.json()).error,"TENANT_DATA_SCOPE_UNAVAILABLE",path);
    assert.equal(reads,0,path);
  }
});

test("legacy unscoped directory requests are rejected even for platform managers", async () => {
  let reads = 0;
  const DB = {prepare(){reads++;throw new Error("unscoped directory query forbidden");}};
  const response = await worker.fetch(new Request("https://example.test/api/clients",{
    headers:{cookie:"prochelia_session=valid-test-session"}
  }),{DB});
  assert.equal(response.status,409);
  assert.equal((await response.json()).error,"ORGANIZATION_CONTEXT_REQUIRED");
  assert.equal(reads,0);
});

test("tenant finance dashboard scopes payments, ledger and payouts to the verified organization", async () => {
  const calls = [];
  const DB = {
    prepare(sql) {
      const call = {sql,values:[]};
      const q = {
        bind(...values) { call.values = values; return q; },
        async all() {
          calls.push(call);
          if (sql.includes("sqlite_master")) return {results:[{name:"organizations"},{name:"organization_memberships"}]};
          if (sql === "PRAGMA table_info(organizations)") return {results:["id","slug","name","legal_name","country_code","status","created_by_user_id","creation_key"].map(name=>({name}))};
          if (sql === "PRAGMA table_info(organization_memberships)") return {results:["id","organization_id","user_id","role","status"].map(name=>({name}))};
          if (sql.includes("FROM organization_memberships")) return {results:[{id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:"FINANCE"}]};
          if (sql.includes("FROM payment_transactions")) return {results:[{id:"tx-a",status:"paid",gross_cents:10000,commission_cents:2000,provider_fee_cents:100,refund_cents:0,net_intervenant_cents:7900}]};
          if (sql.includes("FROM finance_workspace_entries")) return {results:[{id:"entry-a",direction:"IN",amount_cents:1000}]};
          if (sql.includes("FROM payout_requests")) return {results:[{id:"payout-a",amount_cents:500,status:"requested"}]};
          throw new Error("Unexpected finance query: "+sql);
        },
        async first() {
          calls.push(call);
          if (sql.includes("COUNT(*) AS n")) return {n:0};
          throw new Error("Unexpected finance scalar query: "+sql);
        }
      };
      return q;
    }
  };
  const request = new Request("https://example.test/api/finance/dashboard",{headers:{"x-belybuz-organization-id":"org-a"}});
  const response = await tenantFinanceDashboard(request,{DB},async()=>({user:{id:"finance-user",role:"gerante",email:"finance@example.invalid"}}));
  assert.equal(response.status,200);
  const body = await response.json();
  assert.equal(body.tenant_id,"org-a");
  assert.equal(body.workspace.payments[0].id,"tx-a");
  assert.equal(body.workspace.payouts[0].id,"payout-a");
  assert.equal(body.workspace.summary.transactions,1);
  assert.equal(body.workspace.data_scope.completeness,"TENANT_SCOPED_ROWS_ONLY");
  assert.equal(body.workspace.data_scope.legacy_unassigned_included,false);
  const scoped = calls.filter(x=>!x.sql.includes("COUNT(*)") && (x.sql.includes("FROM payment_transactions") || x.sql.includes("FROM finance_workspace_entries") || x.sql.includes("FROM payout_requests")));
  assert.equal(scoped.length,3);
  for (const query of scoped) {
    assert.match(query.sql,/WHERE tenant_id = \?/);
    assert.deepEqual(query.values,["org-a"]);
  }
});

test("tenant finance dashboard denies a non-finance organization member before finance queries", async () => {
  const calls = [];
  const DB = {
    prepare(sql) {
      return {
        bind() { return this; },
        async all() {
          calls.push(sql);
          if (sql.includes("sqlite_master")) return {results:[{name:"organizations"},{name:"organization_memberships"}]};
          if (sql === "PRAGMA table_info(organizations)") return {results:["id","slug","name","legal_name","country_code","status","created_by_user_id","creation_key"].map(name=>({name}))};
          if (sql === "PRAGMA table_info(organization_memberships)") return {results:["id","organization_id","user_id","role","status"].map(name=>({name}))};
          if (sql.includes("FROM organization_memberships")) return {results:[{id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:"MEMBER"}]};
          throw new Error("Finance data must not be queried");
        }
      };
    }
  };
  const request = new Request("https://example.test/api/finance/dashboard",{headers:{"x-belybuz-organization-id":"org-a"}});
  const response = await tenantFinanceDashboard(request,{DB},async()=>({user:{id:"member",role:"client"}}));
  assert.equal(response.status,403);
  assert.equal((await response.json()).error,"ORGANIZATION_PERMISSION_DENIED");
  assert.equal(calls.some(sql=>sql.includes("FROM payment_transactions")),false);
});

test("tenant operations dashboard scopes every aggregate to the verified organization", async () => {
  const calls = [];
  const DB = {
    prepare(sql) {
      const call = {sql,values:[]};
      const q = {
        bind(...values) { call.values=values; return q; },
        async all() {
          calls.push(call);
          if (sql.includes("sqlite_master")) return {results:[{name:"organizations"},{name:"organization_memberships"}]};
          if (sql === "PRAGMA table_info(organizations)") return {results:["id","slug","name","legal_name","country_code","status","created_by_user_id","creation_key"].map(name=>({name}))};
          if (sql === "PRAGMA table_info(organization_memberships)") return {results:["id","organization_id","user_id","role","status"].map(name=>({name}))};
          if (sql.includes("FROM organization_memberships")) return {results:[{id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:"MANAGER"}]};
          throw new Error("Unexpected operations list query: "+sql);
        },
        async first() { calls.push(call); return {n:4}; }
      };
      return q;
    }
  };
  const request = new Request("https://example.test/api/ops/dashboard",{headers:{"x-belybuz-organization-id":"org-a"}});
  const response = await tenantOperationsDashboard(request,{DB},async()=>({user:{id:"manager",role:"gerante"}}));
  assert.equal(response.status,200);
  const body = await response.json();
  assert.equal(body.tenant_id,"org-a");
  assert.equal(body.scope,"TENANT");
  assert.equal(body.dashboard.open_cases,4);
  const queries = calls.filter(x=>x.sql.includes("tenant_id = ?"));
  assert.equal(queries.length,7);
  for (const query of queries) assert.deepEqual(query.values,["org-a"]);
});

test("tenant journal filters its requested table by the verified organization", async () => {
  const calls = [];
  const DB = {
    prepare(sql) {
      const call = {sql,values:[]};
      const q = {
        bind(...values) { call.values=values; return q; },
        async all() {
          calls.push(call);
          if (sql.includes("sqlite_master")) return {results:[{name:"organizations"},{name:"organization_memberships"}]};
          if (sql === "PRAGMA table_info(organizations)") return {results:["id","slug","name","legal_name","country_code","status","created_by_user_id","creation_key"].map(name=>({name}))};
          if (sql === "PRAGMA table_info(organization_memberships)") return {results:["id","organization_id","user_id","role","status"].map(name=>({name}))};
          if (sql.includes("FROM organization_memberships")) return {results:[{id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:"OWNER"}]};
          if (sql.includes("FROM operational_cases")) return {results:[{id:"case-a"}]};
          throw new Error("Unexpected journal query: "+sql);
        }
      };
      return q;
    }
  };
  const request = new Request("https://example.test/api/journal?type=operational_cases",{headers:{"x-belybuz-organization-id":"org-a"}});
  const response = await tenantJournal(request,{DB},async()=>({user:{id:"owner",role:"gerante"}}));
  assert.equal(response.status,200);
  const body = await response.json();
  assert.equal(body.tenant_id,"org-a");
  assert.equal(body.rows[0].id,"case-a");
  const query = calls.find(x=>x.sql.includes("FROM operational_cases"));
  assert.match(query.sql,/WHERE tenant_id = \?/);
  assert.deepEqual(query.values,["org-a"]);
});

function tenantWriteDb(options = {}) {
  const calls = [];
  const batchCalls = [];
  return {
    calls,
    batchCalls,
    async batch(statements) {
      batchCalls.push(statements);
      return Promise.all(statements.map(statement => statement.run()));
    },
    prepare(sql) {
      const call = {sql,values:[]};
      const q = {
        bind(...values) { call.values=values; return q; },
        async all() {
          calls.push(call);
          if (sql.includes("sqlite_master")) return {results:[{name:"organizations"},{name:"organization_memberships"}]};
          if (sql === "PRAGMA table_info(organizations)") return {results:["id","slug","name","legal_name","country_code","status","created_by_user_id","creation_key"].map(name=>({name}))};
          if (sql === "PRAGMA table_info(organization_memberships)") return {results:["id","organization_id","user_id","role","status"].map(name=>({name}))};
          if (sql.includes("FROM organization_memberships")) return {results:[{
            id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:options.role||"MANAGER",
            organization_status:"ACTIVE",membership_status:"ACTIVE"
          }]};
          throw new Error("Unexpected tenant write list query: "+sql);
        },
        async first() {
          calls.push(call);
          if (sql.includes("FROM platform_settings")) return null;
          if (/SELECT id FROM (clients|intervenants|missions|business_profiles)/.test(sql)) {
            return options.referenceExists === false ? null : {id:call.values[0]};
          }
          throw new Error("Unexpected tenant write scalar query: "+sql);
        },
        async run() {
          calls.push(call);
          const placeholders = (sql.match(/\?/g)||[]).length;
          assert.equal(call.values.length,placeholders,"SQL binding count must match placeholders: "+sql);
          return {meta:{changes:1}};
        }
      };
      return q;
    }
  };
}

test("tenant case and complaint lists filter every query by the verified organization", async () => {
  const calls=[];
  const DB={
    prepare(sql) {
      const call={sql,values:[]};
      const q={
        bind(...values){call.values=values;return q;},
        async all(){
          calls.push(call);
          if(sql.includes("sqlite_master"))return {results:[{name:"organizations"},{name:"organization_memberships"}]};
if (sql === "PRAGMA table_info(organizations)") return {results:["id","slug","name","legal_name","country_code","status","created_by_user_id","creation_key"].map(name=>({name}))};
if (sql === "PRAGMA table_info(organization_memberships)") return {results:["id","organization_id","user_id","role","status"].map(name=>({name}))};
          if(sql.includes("FROM organization_memberships"))return {results:[{id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:"MANAGER"}]};
          if(sql.includes("FROM operational_cases"))return {results:[{id:"case-a"}]};
          if(sql.includes("FROM complaints"))return {results:[{id:"complaint-a"}]};
          throw new Error("Unexpected tenant list query: "+sql);
        }
      };
      return q;
    }
  };
  const headers={"x-belybuz-organization-id":"org-a"};
  const auth=async()=>({user:{id:"manager",role:"gerante"}});
  const cases=await tenantCaseList(new Request("https://example.test/api/cases?offset=0",{headers}),{DB},auth);
  const complaints=await tenantComplaintList(new Request("https://example.test/api/complaints?offset=0",{headers}),{DB},auth);
  assert.equal(cases.status,200);
  assert.equal(complaints.status,200);
  assert.equal((await cases.json()).items[0].id,"case-a");
  assert.equal((await complaints.json()).items[0].id,"complaint-a");
  const queries=calls.filter(x=>x.sql.includes("FROM operational_cases")||x.sql.includes("FROM complaints"));
  assert.equal(queries.length,2);
  for(const query of queries){
    assert.match(query.sql,/WHERE tenant_id = \?/);
    assert.deepEqual(query.values,["org-a",101,0]);
  }
});

test("tenant case intake stores tenant_id and never auto-executes a Copilot proposal", async () => {
  const DB = tenantWriteDb();
  const request = new Request("https://example.test/api/cases",{
    method:"POST",
    headers:{"content-type":"application/json","x-belybuz-organization-id":"org-a"},
    body:JSON.stringify({case_type:"litige",impact_level:"HIGH",description:"Dispute to review"})
  });
  const response = await tenantCreateCase(request,{DB},async()=>({user:{id:"manager-1",role:"gerante"}}));
  assert.equal(response.status,201);
  const body = await response.json();
  assert.equal(body.tenant_id,"org-a");
  assert.equal(body.status,"WAITING_MANAGER");
  assert.equal(body.requires_manager,true);
  const caseInsert = DB.calls.find(x=>x.sql.includes("INSERT INTO operational_cases"));
  const copilotInsert = DB.calls.find(x=>x.sql.includes("INSERT INTO copilot_log"));
  assert.match(caseInsert.sql,/\(id,tenant_id,/);
  assert.equal(caseInsert.values[1],"org-a");
  assert.match(copilotInsert.sql,/\(id,tenant_id,/);
  assert.equal(copilotInsert.values[1],"org-a");
  assert.equal(DB.calls.some(x=>x.sql.includes("UPDATE missions")||x.sql.includes("INSERT INTO action_outbox")),false);
  assert.equal(DB.batchCalls.length,1);
  assert.equal(DB.batchCalls[0].length,2);
});

test("tenant case and complaint intake reject invalid risk values before writes", async () => {
  const caseDB=tenantWriteDb();
  const caseResponse=await tenantCreateCase(new Request("https://example.test/api/cases",{
    method:"POST",headers:{"content-type":"application/json","x-belybuz-organization-id":"org-a"},
    body:JSON.stringify({case_type:"litige",impact_level:"EXTREME"})
  }),{DB:caseDB},async()=>({user:{id:"manager-1",role:"gerante"}}));
  assert.equal(caseResponse.status,400);
  assert.equal((await caseResponse.json()).error,"INVALID_IMPACT_LEVEL");
  assert.equal(caseDB.batchCalls.length,0);

  const complaintDB=tenantWriteDb();
  const complaintResponse=await tenantComplaintCreate(new Request("https://example.test/api/complaints",{
    method:"POST",headers:{"content-type":"application/json","x-belybuz-organization-id":"org-a"},
    body:JSON.stringify({category:"litige",severity:"EXTREME"})
  }),{DB:complaintDB},async()=>({user:{id:"manager-1",role:"gerante"}}));
  assert.equal(complaintResponse.status,400);
  assert.equal((await complaintResponse.json()).error,"INVALID_SEVERITY");
  assert.equal(complaintDB.batchCalls.length,0);
});

test("tenant case intake rejects cross-tenant resource references before any write", async () => {
  const DB = tenantWriteDb({referenceExists:false});
  const request = new Request("https://example.test/api/cases",{
    method:"POST",
    headers:{"content-type":"application/json","x-belybuz-organization-id":"org-a"},
    body:JSON.stringify({case_type:"litige",mission_id:"mission-from-org-b"})
  });
  const response = await tenantCreateCase(request,{DB},async()=>({user:{id:"manager-1",role:"gerante"}}));
  assert.equal(response.status,404);
  assert.equal((await response.json()).error,"TENANT_REFERENCE_NOT_FOUND");
  assert.equal(DB.calls.some(x=>x.sql.startsWith("INSERT")),false);
});

test("tenant case intake validates and stores B2B company references within the selected organization", async () => {
  const DB = tenantWriteDb();
  const request = new Request("https://example.test/api/cases",{
    method:"POST",
    headers:{"content-type":"application/json","x-belybuz-organization-id":"org-a"},
    body:JSON.stringify({case_type:"litige",company_id:"company-org-a"})
  });
  const response = await tenantCreateCase(request,{DB},async()=>({user:{id:"manager-1",role:"gerante"}}));
  assert.equal(response.status,201);
  const validation = DB.calls.find(x=>x.sql.includes("FROM business_profiles"));
  assert.deepEqual(validation.values,["company-org-a","org-a"]);
  const insert = DB.calls.find(x=>x.sql.includes("INSERT INTO operational_cases"));
  assert.equal(insert.values[6],"company-org-a");
});

test("tenant complaint intake creates complaint and linked case in the same organization", async () => {
  const DB = tenantWriteDb();
  const request = new Request("https://example.test/api/complaints",{
    method:"POST",
    headers:{"content-type":"application/json","x-belybuz-organization-id":"org-a"},
    body:JSON.stringify({category:"litige",severity:"HIGH",description:"Complaint for review"})
  });
  const response = await tenantComplaintCreate(request,{DB},async()=>({user:{id:"manager-1",role:"gerante"}}));
  assert.equal(response.status,201);
  const body = await response.json();
  assert.equal(body.tenant_id,"org-a");
  assert.equal(body.status,"WAITING_MANAGER");
  const complaintInsert = DB.calls.find(x=>x.sql.includes("INSERT INTO complaints"));
  const caseInsert = DB.calls.find(x=>x.sql.includes("INSERT INTO operational_cases"));
  const copilotInsert = DB.calls.find(x=>x.sql.includes("INSERT INTO copilot_log"));
  assert.equal(DB.batchCalls.length,1);
  assert.equal(DB.batchCalls[0].length,3);
  for (const insert of [complaintInsert,caseInsert,copilotInsert]) {
    assert.ok(insert);
    assert.match(insert.sql,/tenant_id/);
    assert.ok(insert.values.includes("org-a"));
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


test("tenant case creation rejects an oversized streamed body before any business write", async () => {
  const DB = tenantDirectoryDb([{id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:"OWNER"}]);
  const request = new Request("https://example.test/api/tenant/cases", {
    method:"POST",
    headers:{"content-type":"application/json","x-belybuz-organization-id":"org-a"},
    body:"x".repeat(8193)
  });
  const response = await tenantCreateCase(request,{DB},async()=>({user:{id:"manager-1",role:"gerante"}}));
  assert.equal(response.status,413);
  assert.equal((await response.json()).error,"BODY_TOO_LARGE");
  assert.equal(DB.calls.some(x=>/INSERT INTO operational_cases|INSERT INTO copilot_log/.test(x.sql)),false);
});

test("tenant complaint creation rejects an oversized streamed body before any business write", async () => {
  const DB = tenantDirectoryDb([{id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:"OWNER"}]);
  const request = new Request("https://example.test/api/tenant/complaints", {
    method:"POST",
    headers:{"content-type":"application/json","x-belybuz-organization-id":"org-a"},
    body:"x".repeat(8193)
  });
  const response = await tenantComplaintCreate(request,{DB},async()=>({user:{id:"manager-1",role:"gerante"}}));
  assert.equal(response.status,413);
  assert.equal((await response.json()).error,"BODY_TOO_LARGE");
  assert.equal(DB.calls.some(x=>/INSERT INTO complaints|INSERT INTO operational_cases|INSERT INTO copilot_log/.test(x.sql)),false);
});


test("case approval cannot resolve a case owned by another organization", async () => {
  const foreignCase = {
    id:"case-org-b", tenant_id:"org-b", status:"OPEN", requires_manager:1,
    proposed_solution_json:JSON.stringify({action:"RESOLVE_CASE",solution:{steps:[]}})
  };
  const DB = tenantDirectoryDb(
    [{id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:"OWNER"}],
    [],
    foreignCase
  );
  const request = new Request("https://example.test/api/cases/approve", {
    method:"POST",
    headers:{"content-type":"application/json","x-belybuz-organization-id":"org-a"},
    body:JSON.stringify({case_id:"case-org-b"})
  });
  const response = await approveOperationalCase(
    request,{DB},async()=>({user:{id:"manager-1",role:"gerante"}})
  );
  assert.equal(response.status,409);
  assert.equal((await response.json()).error,"CASE_NOT_FOUND");
  const lookup = DB.calls.find(x=>x.sql.includes("FROM operational_cases"));
  assert.match(lookup.sql,/WHERE id=\? AND tenant_id=\?/);
  assert.deepEqual(lookup.values,["case-org-b","org-a"]);
  assert.equal(DB.calls.some(x=>/UPDATE operational_cases|INSERT INTO case_actions|UPDATE copilot_log/.test(x.sql)),false);
});


test("tenant case approval writes tenant-scoped action, outbox and audit records", async () => {
  const calls = [];
  const caseRow = {
    id:"case-org-a", tenant_id:"org-a", status:"OPEN", requires_manager:1,
    context_json:JSON.stringify({refund_cents:1250}),
    proposed_solution_json:JSON.stringify({
      action:"REFUND_REQUEST",
      solution:{steps:["review"],notification:"Review required"}
    }),
    case_type:"reclamation_client", mission_id:null, client_id:null, company_id:null
  };
  const DB = {
    calls,
    prepare(sql) {
      const call = {sql,values:[]};
      const query = {
        bind(...values) { call.values=values; return query; },
        async all() {
          calls.push(call);
          if (sql.includes("sqlite_master")) return {results:[{name:"organizations"},{name:"organization_memberships"}]};
          if (sql === "PRAGMA table_info(organizations)") return {results:["id","slug","name","legal_name","country_code","status","created_by_user_id"].map(name=>({name}))};
          if (sql === "PRAGMA table_info(organization_memberships)") return {results:["id","organization_id","user_id","role","status"].map(name=>({name}))};
          if (sql.includes("FROM organization_memberships")) return {results:[{id:"org-a",slug:"org-a",name:"Org A",country_code:"FR",role:"OWNER"}]};
          throw new Error("Unexpected all query: "+sql);
        },
        async first() {
          calls.push(call);
          if (sql.includes("FROM operational_cases")) return call.values[1] === "org-a" ? caseRow : null;
          if (sql.includes("FROM action_outbox")) return null;
          throw new Error("Unexpected first query: "+sql);
        },
        async run() {
          calls.push(call);
          return {meta:{changes:1}};
        }
      };
      return query;
    }
  };
  const request = new Request("https://example.test/api/cases/approve", {
    method:"POST",
    headers:{"content-type":"application/json","x-belybuz-organization-id":"org-a"},
    body:JSON.stringify({case_id:"case-org-a"})
  });
  const response = await approveOperationalCase(
    request,{DB},async()=>({user:{id:"manager-1",role:"gerante"}})
  );
  assert.equal(response.status,200);
  const inserts = calls.filter(x=>/^INSERT INTO (case_actions|action_outbox|activity_journal)/.test(x.sql));
  assert.equal(inserts.length,4);
  for (const insert of inserts) {
    assert.match(insert.sql,/tenant_id/);
    assert.ok(insert.values.includes("org-a"));
  }
  const actionInsert = inserts.find(x=>x.sql.includes("INSERT INTO case_actions"));
  const outboxInsert = inserts.find(x=>x.sql.includes("INSERT INTO action_outbox"));
  assert.ok(actionInsert.values.includes("case-org-a"));
  assert.ok(outboxInsert.values.includes("case-org-a"));
});


test("tenant case intake rejects every foreign client, provider, mission, company and replacement reference", async () => {
  const cases = [
    {field:"client_id",value:"client-org-b"},
    {field:"intervenant_id",value:"provider-org-b"},
    {field:"mission_id",value:"mission-org-b"},
    {field:"company_id",value:"company-org-b"},
    {field:"context",value:{replacement_intervenant_id:"provider-org-b"}}
  ];
  for (const entry of cases) {
    const DB = tenantWriteDb({referenceExists:false});
    const body = {case_type:"litige",[entry.field]:entry.value};
    const response = await tenantCreateCase(new Request("https://example.test/api/cases",{
      method:"POST",
      headers:{"content-type":"application/json","x-belybuz-organization-id":"org-a"},
      body:JSON.stringify(body)
    }),{DB},async()=>({user:{id:"manager-1",role:"gerante"}}));
    assert.equal(response.status,404,entry.field);
    assert.equal((await response.json()).error,"TENANT_REFERENCE_NOT_FOUND",entry.field);
    assert.equal(DB.batchCalls.length,0,entry.field);
    assert.equal(DB.calls.some(x=>x.sql.startsWith("INSERT")),false,entry.field);
  }
});

test("tenant complaint intake rejects foreign client, provider, mission and company references before batch writes", async () => {
  const cases = [
    {field:"client_id",value:"client-org-b"},
    {field:"intervenant_id",value:"provider-org-b"},
    {field:"mission_id",value:"mission-org-b"},
    {field:"company_id",value:"company-org-b"}
  ];
  for (const entry of cases) {
    const DB = tenantWriteDb({referenceExists:false});
    const response = await tenantComplaintCreate(new Request("https://example.test/api/complaints",{
      method:"POST",
      headers:{"content-type":"application/json","x-belybuz-organization-id":"org-a"},
      body:JSON.stringify({category:"litige",severity:"HIGH",[entry.field]:entry.value})
    }),{DB},async()=>({user:{id:"manager-1",role:"gerante"}}));
    assert.equal(response.status,404,entry.field);
    assert.equal((await response.json()).error,"TENANT_REFERENCE_NOT_FOUND",entry.field);
    assert.equal(DB.batchCalls.length,0,entry.field);
    assert.equal(DB.calls.some(x=>x.sql.startsWith("INSERT")),false,entry.field);
  }
});


test("payment, payout and legacy finance mutations remain fail-closed before D1", async () => {
  const routes = [
    "/api/payments/mission/create",
    "/api/payments/mission/finalize",
    "/api/payments/payout",
    "/api/payments/dispute",
    "/api/payments/dispute/resolve",
    "/api/finance/entry",
    "/api/finance/problem",
    "/api/finance/problem/resolve",
    "/api/finance/forecast"
  ];
  for (const path of routes) {
    let reads = 0;
    const DB = {prepare(){reads++;throw new Error("financial mutation must remain disabled");}};
    const response = await worker.fetch(new Request("https://example.test"+path,{
      method:"POST",
      headers:{
        "content-type":"application/json",
        "origin":"https://example.test",
        "x-belybuz-organization-id":"org-a"
      },
      body:JSON.stringify({mission_id:"mission-a",amount_cents:100})
    }),{DB});
    assert.equal(response.status,503,path);
    assert.equal((await response.json()).error,"TENANT_DATA_SCOPE_UNAVAILABLE",path);
    assert.equal(reads,0,path);
  }
});
