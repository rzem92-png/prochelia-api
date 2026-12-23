import test from "node:test";
import assert from "node:assert/strict";
import { homeServicesProviderOperations } from "../src/index.js";

function fixture(role, options={}) {
  const calls=[];
  const DB={
    prepare(sql) {
      const st={sql,values:[],bind(...values){this.values=values;return this;},
        async all(){calls.push({op:"all",sql,values:this.values});if(sql.includes("FROM organization_memberships"))return {results:[{organization_id:"org-a",membership_role:role}]};return {results:[]};},
        async first(){calls.push({op:"first",sql,values:this.values});
          if(sql.includes("SELECT 1 AS allowed FROM organization_memberships"))return options.provider?{allowed:1}:null;
          if(sql.includes("SELECT r.id FROM home_service_requests"))return options.ready?{id:"req-a"}:null;
          if(sql.includes("FROM home_service_assignments WHERE"))return options.assignment||null;
          return null;
        },
        async run(){calls.push({op:"run",sql,values:this.values});return {meta:{changes:1}};}
      };return st;
    },
    async batch(statements){calls.push({op:"batch",statements:statements.map(s=>({sql:s.sql,values:s.values}))});return statements.map(()=>({success:true,meta:{changes:1}}));}
  };
  return {env:{DB},calls};
}
const manager={user:{id:"manager-1"}}, provider={user:{id:"provider-1"}};
const resolve=auth=>async()=>auth;
function req(path,body,org="org-a"){
 const url=new URL("https://api.example.test"+path);url.searchParams.set("organization_id",org);
 return new Request(url,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
}

test("manager records append-only verified provider check with tenant and reviewer binding",async()=>{
 const fx=fixture("MANAGER",{provider:true});
 const res=await homeServicesProviderOperations(req("/api/home-services/providers/provider-1/checks",{check_type:"INSURANCE",outcome:"PASS",checked_at:"2026-12-01T00:00:00Z",expires_at:"2027-12-01T00:00:00Z",evidence_object_key:"private/insurance/opaque"}),fx.env,resolve(manager));
 const body=await res.json();
 assert.equal(res.status,201);assert.equal(body.check.outcome,"PASS");assert.equal(body.check.reviewed_by_user_id,"manager-1");
 const write=fx.calls.find(x=>x.op==="run");
 assert.match(write.sql,/INSERT INTO home_service_provider_checks/);
 assert.equal(write.values[1],"org-a");assert.equal(write.values[2],"provider-1");assert.equal(write.values[9],"manager-1");
});

test("provider check rejects invalid expiry and PASS without evidence before writes",async()=>{
 for(const body of [
  {check_type:"SKILL",scope_code:"CLEAN",outcome:"PASS",checked_at:"2026-12-01T00:00:00Z",expires_at:"2026-11-01T00:00:00Z"},
  {check_type:"INSURANCE",outcome:"PASS",checked_at:"2026-12-01T00:00:00Z",expires_at:"2027-12-01T00:00:00Z"}
 ]) {
  const fx=fixture("MANAGER",{provider:true});
  const res=await homeServicesProviderOperations(req("/api/home-services/providers/provider-1/checks",body),fx.env,resolve(manager));
  assert.equal(res.status,400);assert.equal(fx.calls.some(x=>x.op==="run"),false);
 }
});

test("manager proposes assignment only against an accepted request and quote",async()=>{
 const fx=fixture("MANAGER",{ready:true,provider:true});
 const res=await homeServicesProviderOperations(req("/api/home-services/requests/req-a/assignments",{provider_user_id:"provider-1",quote_id:"quote-a"}),fx.env,resolve(manager));
 const body=await res.json();
 assert.equal(res.status,201);assert.equal(body.assignment.status,"PROPOSED");
 const batch=fx.calls.find(x=>x.op==="batch");
 assert.equal(batch.statements.length,2);
 assert.match(batch.statements[0].sql,/INSERT INTO home_service_assignments/);
 assert.match(batch.statements[1].sql,/PROVIDER_ASSIGNMENT_PROPOSED/);
});

test("only assigned provider can accept; database eligibility trigger remains final gate",async()=>{
 const fx=fixture("PROVIDER",{assignment:{id:"assignment-a",request_id:"req-a",status:"PROPOSED"}});
 const res=await homeServicesProviderOperations(req("/api/home-services/assignments/assignment-a/respond",{decision:"ACCEPT"}),fx.env,resolve(provider));
 const body=await res.json();
 assert.equal(res.status,200);assert.equal(body.status,"ACCEPTED");
 const batch=fx.calls.find(x=>x.op==="batch");
 assert.equal(batch.statements.length,3);
 assert.match(batch.statements[0].sql,/status='ACCEPTED'/);
 assert.match(batch.statements[1].sql,/status='SCHEDULED'/);
 assert.match(batch.statements[2].sql,/PROVIDER_ASSIGNMENT_ACCEPTED/);
});

test("assigned provider may decline without scheduling the request",async()=>{
 const fx=fixture("PROVIDER",{assignment:{id:"assignment-a",request_id:"req-a",status:"PROPOSED"}});
 const res=await homeServicesProviderOperations(req("/api/home-services/assignments/assignment-a/respond",{decision:"DECLINE"}),fx.env,resolve(provider));
 assert.equal(res.status,200);assert.equal((await res.json()).status,"DECLINED");
 const batch=fx.calls.find(x=>x.op==="batch");
 assert.equal(batch.statements.length,2);
 assert.equal(batch.statements.some(x=>x.sql.includes("SET status='SCHEDULED'")),false);
});

test("manager cannot respond as provider and unauthenticated access never queries D1",async()=>{
 const fx=fixture("MANAGER");
 const denied=await homeServicesProviderOperations(req("/api/home-services/assignments/assignment-a/respond",{decision:"ACCEPT"}),fx.env,resolve(manager));
 assert.equal(denied.status,403);
 const anon=fixture("PROVIDER");
 const noAuth=await homeServicesProviderOperations(req("/api/home-services/providers/provider-1/checks",{check_type:"IDENTITY"}),anon.env,async()=>null);
 assert.equal(noAuth.status,401);assert.equal(anon.calls.length,0);
});
