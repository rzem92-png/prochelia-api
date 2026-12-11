import test from "node:test";
import assert from "node:assert/strict";
import { missionList } from "../src/index.js";

const user={id:"user-client",role:"client"};

function request(url="https://api.example.test/api/missions?offset=0") {
  return new Request(url,{headers:{"x-belybuz-organization-id":"org-a"}});
}

function fakeDb(results=[]) {
  const calls=[];
  return {
    calls,
    prepare(sql) {
      return {
        sql, values:[],
        bind(...values){this.values=values;return this;},
        async all(){calls.push({sql,values:this.values});return {results};}
      };
    }
  };
}

test("mission list requires an authenticated user before tenant or database access", async()=>{
  let tenantCalls=0;
  const db=fakeDb();
  const response=await missionList(request(),{DB:db},async()=>null,async()=>{tenantCalls++;return {ok:true,tenant:{organization_id:"org-a",role:"OWNER"}};});
  assert.equal(response.status,401);
  assert.equal(tenantCalls,0);
  assert.equal(db.calls.length,0);
});

test("mission list enforces missions:read tenant membership and returns bounded read-only fields", async()=>{
  const db=fakeDb([{id:"m-1",status:"requested",start_at:"2026-12-12T10:00:00Z",end_at:null,prestation_name:"Aide à domicile"}]);
  let permission;
  const response=await missionList(request(),{DB:db},async()=>({user}),async(_req,_db,_user,p)=>{permission=p;return {ok:true,tenant:{organization_id:"org-a",role:"CLIENT"}};});
  assert.equal(response.status,200);
  assert.equal(permission,"missions:read");
  const body=await response.json();
  assert.equal(body.read_only,true);
  assert.equal(body.items.length,1);
  assert.equal(body.items[0].id,"m-1");
  assert.equal(body.items[0].prestation_name,"Aide à domicile");
  assert.equal(Object.hasOwn(body.items[0],"address"),false);
  assert.equal(Object.hasOwn(body.items[0],"price_client"),false);
  assert.equal(Object.hasOwn(body.items[0],"commission"),false);
  const call=db.calls[0];
  assert.match(call.sql,/mission_link\.resource_type = 'mission'/);
  assert.match(call.sql,/client_link\.resource_type = 'client'/);
  assert.match(call.sql,/provider_link\.resource_type = 'intervenant'/);
  assert.match(call.sql,/c\.user_id = \?/);
  assert.match(call.sql,/i\.user_id = \?/);
  assert.deepEqual(call.values,["org-a","CLIENT","user-client","CLIENT","user-client",51,0]);
});

test("mission list rejects invalid pagination and tenant permission failures",async()=>{
  const db=fakeDb();
  const badOffset=await missionList(request("https://api.example.test/api/missions?offset=-1"),{DB:db},async()=>({user}),async()=>({ok:true,tenant:{organization_id:"org-a",role:"OWNER"}}));
  assert.equal(badOffset.status,400);
  const excessiveOffset=await missionList(request("https://api.example.test/api/missions?offset=100001"),{DB:db},async()=>({user}),async()=>({ok:true,tenant:{organization_id:"org-a",role:"OWNER"}}));
  const duplicateOffset=await missionList(request("https://api.example.test/api/missions?offset=0&offset=50"),{DB:db},async()=>({user}),async()=>({ok:true,tenant:{organization_id:"org-a",role:"OWNER"}}));
  assert.equal(duplicateOffset.status,400);
  assert.equal((await duplicateOffset.json()).error,"INVALID_OFFSET");
  assert.equal(excessiveOffset.status,400);
  assert.equal((await excessiveOffset.json()).error,"OFFSET_OUT_OF_RANGE");
  const denied=await missionList(request(),{DB:db},async()=>({user}),async()=>({ok:false,status:403,error:"ORGANIZATION_PERMISSION_DENIED"}));
  assert.equal(denied.status,403);
  assert.equal((await denied.json()).error,"ORGANIZATION_PERMISSION_DENIED");
  assert.equal(db.calls.length,0);
});


test("mission list returns a stable nested pagination contract at the page boundary", async()=> {
  const rows=Array.from({length:51},(_,index)=>({
    id:`m-${index+51}`,
    status:"requested",
    start_at:"2026-12-12T10:00:00Z",
    end_at:null,
    prestation_name:"Aide à domicile"
  }));
  const db=fakeDb(rows);
  const response=await missionList(
    request("https://api.example.test/api/missions?offset=50"),
    {DB:db},
    async()=>({user}),
    async()=>({ok:true,tenant:{organization_id:"org-a",role:"CLIENT"}})
  );
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.items.length,50);
  assert.equal(body.items[0].id,"m-51");
  assert.deepEqual(body.pagination,{
    offset:50,
    limit:50,
    returned:50,
    has_more:true,
    next_offset:100
  });
  assert.equal(Object.hasOwn(body,"next_offset"),false);
  assert.equal(Object.hasOwn(body,"has_more"),false);
  assert.equal(db.calls[0].values.at(-2),51);
  assert.equal(db.calls[0].values.at(-1),50);
});
