import test from "node:test";
import assert from "node:assert/strict";
import { missionDetail } from "../src/index.js";

const user={id:"user-client",role:"client"};
function request(){return new Request("https://api.example.test/api/missions/mission-1",{headers:{"x-belybuz-organization-id":"org-a"}});}
function fakeDb(row=null){
  const calls=[];
  return {
    calls,
    prepare(sql){
      return {
        sql,values:[],
        bind(...values){this.values=values;return this;},
        async first(){calls.push({sql,values:this.values});return row;}
      };
    }
  };
}

test("mission detail authenticates before tenant or database access",async()=>{
  let tenantCalls=0;
  const db=fakeDb();
  const response=await missionDetail(request(),{DB:db},"mission-1",async()=>null,async()=>{tenantCalls++;return {ok:true,tenant:{organization_id:"org-a",role:"OWNER"}};});
  assert.equal(response.status,401);
  assert.equal(tenantCalls,0);
  assert.equal(db.calls.length,0);
});

test("mission detail enforces tenant membership and exposes only minimal fields",async()=>{
  const db=fakeDb({id:"mission-1",status:"requested",start_at:"2026-12-12T10:00:00Z",end_at:null,prestation_name:"Aide à domicile"});
  let permission;
  const response=await missionDetail(request(),{DB:db}, "mission-1", async()=>({user}), async(_req,_db,_user,p)=>{permission=p;return {ok:true,tenant:{organization_id:"org-a",role:"CLIENT"}};});
  assert.equal(response.status,200);
  assert.equal(permission,"missions:read");
  const body=await response.json();
  assert.equal(body.read_only,true);
  assert.equal(body.item.id,"mission-1");
  assert.equal(body.item.prestation_name,"Aide à domicile");
  for(const field of ["address","phone","email","price_client","price_intervenant","commission","client_name","intervenant_name","payment_status"]) {
    assert.equal(Object.hasOwn(body.item,field),false,field);
  }
  const call=db.calls[0];
  assert.match(call.sql,/mission_link\.resource_type = 'mission'/);
  assert.match(call.sql,/client_link\.resource_type = 'client'/);
  assert.match(call.sql,/provider_link\.resource_type = 'intervenant'/);
  assert.match(call.sql,/m\.id = \?/);
  assert.match(call.sql,/c\.user_id = \?/);
  assert.match(call.sql,/i\.user_id = \?/);
  assert.deepEqual(call.values,["org-a","mission-1","CLIENT","user-client","CLIENT","user-client"]);
});

test("mission detail conceals absent and out-of-scope mission identifiers",async()=>{
  const db=fakeDb(null);
  const response=await missionDetail(request(),{DB:db},"mission-1",async()=>({user}),async()=>({ok:true,tenant:{organization_id:"org-a",role:"PROVIDER"}}));
  assert.equal(response.status,404);
  assert.equal((await response.json()).error,"MISSION_NOT_FOUND");
});

test("mission detail rejects unsafe identifiers and denied tenant permissions",async()=>{
  const db=fakeDb();
  const invalid=await missionDetail(request(),{DB:db},"../mission-1",async()=>({user}),async()=>({ok:true,tenant:{organization_id:"org-a",role:"OWNER"}}));
  assert.equal(invalid.status,400);
  const denied=await missionDetail(request(),{DB:db},"mission-1",async()=>({user}),async()=>({ok:false,status:403,error:"ORGANIZATION_PERMISSION_DENIED"}));
  assert.equal(denied.status,403);
  assert.equal((await denied.json()).error,"ORGANIZATION_PERMISSION_DENIED");
  assert.equal(db.calls.length,0);
});


test("mission detail RBAC allows SUPPORT, OWNER and MANAGER only inside the active organization",async()=>{
  const row={id:"mission-1",status:"accepted",start_at:"2026-12-12T10:00:00Z",end_at:null,prestation_name:"Aide à domicile"};
  for(const role of ["SUPPORT","OWNER","MANAGER"]){
    const db=fakeDb(row);
    const response=await missionDetail(
      request(),{DB:db},"mission-1",
      async()=>({user}),
      async()=>({ok:true,tenant:{organization_id:"org-a",role}})
    );
    assert.equal(response.status,200,role);
    assert.equal((await response.json()).item.id,"mission-1",role);
    assert.equal(db.calls.length,1,role);
    assert.deepEqual(db.calls[0].values,["org-a","mission-1",role,"user-client",role,"user-client"]);
    assert.match(db.calls[0].sql,/mission_link\.status = 'active'/);
    assert.match(db.calls[0].sql,/client_link\.status = 'active'/);
    assert.match(db.calls[0].sql,/provider_link\.status = 'active'/);
  }
});

test("mission detail denies FINANCE before mission data access",async()=>{
  const db=fakeDb({id:"mission-1"});
  const response=await missionDetail(
    request(),{DB:db},"mission-1",
    async()=>({user}),
    async()=>({ok:false,status:403,error:"ORGANIZATION_PERMISSION_DENIED"})
  );
  assert.equal(response.status,403);
  assert.equal((await response.json()).error,"ORGANIZATION_PERMISSION_DENIED");
  assert.equal(db.calls.length,0);
});

test("mission detail returns the same generic 404 for another organization's mission and a missing identifier",async()=>{
  const db=fakeDb(null);
  const response=await missionDetail(
    request(),{DB:db},"mission-from-org-b",
    async()=>({user}),
    async()=>({ok:true,tenant:{organization_id:"org-a",role:"OWNER"}})
  );
  assert.equal(response.status,404);
  assert.equal((await response.json()).error,"MISSION_NOT_FOUND");
  assert.deepEqual(db.calls[0].values,["org-a","mission-from-org-b","OWNER","user-client","OWNER","user-client"]);
});


test("mission detail uses the real membership permission resolver before querying mission data",async()=>{
  const {resolveTenantContext}=await import("../src/tenant-context.js");
  for(const role of ["SUPPORT","OWNER","MANAGER"]){
    const queries=[];
    const db={
      prepare(sql){
        return {
          bind(...values){
            return {
              async first(){
                queries.push({sql,values});
                if(sql.includes("FROM organization_memberships")) return {
                  membership_id:"membership-a",
                  organization_id:"org-a",
                  organization_role:role
                };
                if(sql.includes("FROM missions m")) return {
                  id:"mission-1",status:"accepted",start_at:null,end_at:null,prestation_name:"Aide à domicile"
                };
                throw new Error("Unexpected query");
              }
            };
          }
        };
      }
    };
    const response=await missionDetail(
      request(),{DB:db},"mission-1",
      async()=>({user}),
      resolveTenantContext
    );
    assert.equal(response.status,200,role);
    assert.equal(queries.length,2,role);
    assert.deepEqual(queries[0].values,["user-client","org-a"]);
    assert.equal(queries[1].values[0],"org-a");
  }

  const financeQueries=[];
  const financeDb={
    prepare(sql){
      return {bind(...values){return {async first(){
        financeQueries.push({sql,values});
        return {
          membership_id:"membership-finance",
          organization_id:"org-a",
          organization_role:"FINANCE"
        };
      }};}};
    }
  };
  const denied=await missionDetail(
    request(),{DB:financeDb},"mission-1",
    async()=>({user}),
    resolveTenantContext
  );
  assert.equal(denied.status,403);
  assert.equal((await denied.json()).error,"ORGANIZATION_PERMISSION_DENIED");
  assert.equal(financeQueries.length,1);
  assert.match(financeQueries[0].sql,/organization_memberships/);
});


test("mission detail fails closed for revoked membership and inactive organization as separate states",async()=>{
  const {resolveTenantContext}=await import("../src/tenant-context.js");
  const scenarios=[
    {name:"revoked membership",membershipStatus:"revoked",organizationStatus:"active"},
    {name:"inactive organization",membershipStatus:"active",organizationStatus:"suspended"}
  ];
  for(const scenario of scenarios){
    const queries=[];
    const db={
      prepare(sql){
        return {bind(...values){return {async first(){
          queries.push({sql,values});
          // Model the rows that the real SQL filters must exclude.
          assert.match(sql,/om\.status = 'active'/,scenario.name);
          assert.match(sql,/o\.status = 'active'/,scenario.name);
          const candidate={
            membership_id:"membership-a",
            organization_id:"org-a",
            organization_role:"OWNER",
            membership_status:scenario.membershipStatus,
            organization_status:scenario.organizationStatus
          };
          return candidate.membership_status==="active" && candidate.organization_status==="active"
            ? candidate
            : null;
        }};}};
      }
    };
    const response=await missionDetail(
      request(),{DB:db},"mission-1",
      async()=>({user}),
      resolveTenantContext
    );
    assert.equal(response.status,403,scenario.name);
    assert.equal((await response.json()).error,"ORGANIZATION_MEMBERSHIP_REQUIRED",scenario.name);
    assert.equal(queries.length,1,scenario.name);
    assert.deepEqual(queries[0].values,["user-client","org-a"],scenario.name);
  }
});


test("mission detail response is no-store and exposes only the approved read-only fields",async()=>{
  const db=fakeDb({
    id:"mission-safe-1",
    status:"accepted",
    start_at:"2026-12-12T10:00:00Z",
    end_at:"2026-12-12T11:00:00Z",
    prestation_name:"Aide à domicile"
  });
  const response=await missionDetail(
    request(),{DB:db},"mission-safe-1",
    async()=>({user}),
    async()=>({ok:true,tenant:{organization_id:"org-a",role:"OWNER"}})
  );
  assert.equal(response.status,200);
  assert.equal(response.headers.get("cache-control"),"no-store");
  const body=await response.json();
  assert.deepEqual(Object.keys(body).sort(),["item","ok","read_only","version"].sort());
  assert.deepEqual(Object.keys(body.item).sort(),["end_at","id","prestation_name","start_at","status"].sort());
  assert.equal(body.read_only,true);
  assert.match(db.calls[0].sql,/SELECT m\.id, m\.status, m\.start_at, m\.end_at, p\.name AS prestation_name/);
  assert.doesNotMatch(db.calls[0].sql,/address|phone|email|bank|amount|payment|internal_note/i);
});


test("mission detail binds client and provider identities into role-specific ownership predicates",async()=>{
  const row={id:"mission-1",status:"accepted",start_at:null,end_at:null,prestation_name:"Aide à domicile"};
  const scenarios=[
    {name:"client owner",role:"CLIENT",userId:"client-user",expected:200,values:["org-a","mission-1","CLIENT","client-user","CLIENT","client-user"]},
    {name:"client foreign user",role:"CLIENT",userId:"other-client",expected:404,values:["org-a","mission-1","CLIENT","other-client","CLIENT","other-client"]},
    {name:"assigned provider",role:"PROVIDER",userId:"provider-user",expected:200,values:["org-a","mission-1","PROVIDER","provider-user","PROVIDER","provider-user"]},
    {name:"different provider",role:"PROVIDER",userId:"other-provider",expected:404,values:["org-a","mission-1","PROVIDER","other-provider","PROVIDER","other-provider"]}
  ];
  for(const scenario of scenarios){
    const db=fakeDb(scenario.expected===200?row:null);
    const actor={id:scenario.userId,role:scenario.role.toLowerCase()};
    const response=await missionDetail(
      request(),{DB:db},"mission-1",
      async()=>({user:actor}),
      async()=>({ok:true,tenant:{organization_id:"org-a",role:scenario.role}})
    );
    assert.equal(response.status,scenario.expected,scenario.name);
    if(scenario.expected===404){
      assert.equal((await response.json()).error,"MISSION_NOT_FOUND",scenario.name);
    }else{
      assert.equal((await response.json()).item.id,"mission-1",scenario.name);
    }
    assert.equal(db.calls.length,1,scenario.name);
    const call=db.calls[0];
    assert.match(call.sql,/\(\? != 'CLIENT' OR c\.user_id = \?\)/,scenario.name);
    assert.match(call.sql,/\(\? != 'PROVIDER' OR i\.user_id = \?\)/,scenario.name);
    assert.deepEqual(call.values,scenario.values,scenario.name);
  }
});
