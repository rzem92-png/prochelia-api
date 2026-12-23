import test from "node:test";
import assert from "node:assert/strict";
import { homeServicesQuotes } from "../src/index.js";

function fixture(role, options = {}) {
  const calls=[];
  const DB={
    prepare(sql) {
      const st={sql,values:[],bind(...values){this.values=values;return this;},
        async all(){calls.push({op:"all",sql,values:this.values});if(sql.includes("FROM organization_memberships"))return {results:[{organization_id:"org-a",membership_role:role}]};return {results:[]};},
        async first(){calls.push({op:"first",sql,values:this.values});if(sql.includes("FROM home_service_requests WHERE organization_id=? AND id=?"))return options.request||null;if(sql.includes("COALESCE(MAX(version)"))return {next_version:2};if(sql.includes("FROM home_service_quotes q JOIN home_service_requests"))return options.quote||null;if(sql.includes("SELECT 1 AS allowed"))return options.owned?{allowed:1}:null;return null;},
        async run(){calls.push({op:"run",sql,values:this.values});return {meta:{changes:1}};}
      };return st;
    },
    async batch(statements){calls.push({op:"batch",statements:statements.map(s=>({sql:s.sql,values:s.values}))});return statements.map(()=>({success:true,meta:{changes:1}}));}
  };
  return {env:{DB},calls};
}
const manager={user:{id:"manager-1",role:"gerante"}};
const client={user:{id:"client-1",role:"client"}};
const resolve=auth=>async()=>auth;
function request(path,method,body,roleOrg="org-a"){
  const url=new URL("https://api.example.test"+path);url.searchParams.set("organization_id",roleOrg);
  return new Request(url,{method,headers:body?{"content-type":"application/json"}:{},body:body?JSON.stringify(body):undefined});
}

test("manager safety review clears request and moves it into qualification",async()=>{
  const fx=fixture("MANAGER");
  const res=await homeServicesQuotes(request("/api/home-services/requests/req-a/safety-review","POST",{outcome:"CLEARED"}),fx.env,resolve(manager));
  const body=await res.json();
  assert.equal(res.status,200);assert.equal(body.status,"QUALIFYING");
  const update=fx.calls.find(x=>x.op==="run"&&x.sql.startsWith("UPDATE home_service_requests"));
  assert.ok(update);assert.deepEqual(update.values.slice(0,4),["CLEARED","manager-1","CLEARED","org-a"]);
  assert.equal(fx.calls.filter(x=>x.op==="run").length,1);
  assert.equal(fx.calls.some(x=>x.values?.[4]==="SAFETY_REVIEW_CLEARED"),false);
});

test("manager can issue an integer-EUR quote only for a cleared qualifying request",async()=>{
  const fx=fixture("MANAGER",{request:{id:"req-a",status:"QUALIFYING",safety_review_status:"CLEARED"}});
  const res=await homeServicesQuotes(request("/api/home-services/requests/req-a/quotes","POST",{total_amount_minor:12500,provider_amount_minor:10000,platform_fee_minor:2500,valid_until:"2099-01-01T00:00:00Z"}),fx.env,resolve(manager));
  const body=await res.json();
  assert.equal(res.status,201);assert.equal(body.quote.status,"ISSUED");assert.equal(body.quote.version,2);
  const batch=fx.calls.find(x=>x.op==="batch");
  assert.equal(batch.statements.length,3);
  assert.match(batch.statements[0].sql,/INSERT INTO home_service_quotes/);
  assert.match(batch.statements[1].sql,/UPDATE home_service_quotes SET status='ISSUED'/);
  assert.match(batch.statements[2].sql,/UPDATE home_service_requests SET status='QUOTED'/);
});

test("quote issue rejects inconsistent totals before database writes",async()=>{
  const fx=fixture("MANAGER",{request:{id:"req-a",status:"QUALIFYING",safety_review_status:"CLEARED"}});
  const res=await homeServicesQuotes(request("/api/home-services/requests/req-a/quotes","POST",{total_amount_minor:12000,provider_amount_minor:10000,platform_fee_minor:2500,valid_until:"2099-01-01T00:00:00Z"}),fx.env,resolve(manager));
  assert.equal(res.status,400);assert.equal((await res.json()).error,"INVALID_QUOTE_AMOUNTS");
  assert.equal(fx.calls.some(x=>x.op==="batch"),false);
});

test("only the owning client can accept an issued quote",async()=>{
  const fx=fixture("CLIENT",{quote:{id:"quote-a",request_id:"req-a",status:"ISSUED",client_user_id:"client-1",request_status:"QUOTED",safety_review_status:"CLEARED"}});
  const res=await homeServicesQuotes(request("/api/home-services/quotes/quote-a/accept","POST",{}),fx.env,resolve(client));
  const body=await res.json();
  assert.equal(res.status,200);assert.equal(body.status,"ACCEPTED");
  const batch=fx.calls.find(x=>x.op==="batch");
  assert.equal(batch.statements.length,2);
  assert.match(batch.statements[0].sql,/UPDATE home_service_quotes SET status='ACCEPTED'/);
  assert.match(batch.statements[1].sql,/UPDATE home_service_requests SET status='ACCEPTED'/);
});

test("provider or unauthenticated actors cannot perform manager quote actions",async()=>{
  const provider=fixture("PROVIDER");
  const denied=await homeServicesQuotes(request("/api/home-services/requests/req-a/safety-review","POST",{outcome:"CLEARED"}),provider.env,resolve({user:{id:"provider-1",role:"intervenant"}}));
  assert.equal(denied.status,403);
  const anonymous=fixture("MANAGER");
  const noAuth=await homeServicesQuotes(request("/api/home-services/requests/req-a/quotes","POST",{total_amount_minor:100,provider_amount_minor:80,platform_fee_minor:20,valid_until:"2099-01-01T00:00:00Z"}),anonymous.env,async()=>null);
  assert.equal(noAuth.status,401);assert.equal(anonymous.calls.length,0);
});
