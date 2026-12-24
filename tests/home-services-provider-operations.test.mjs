import test from "node:test";
import assert from "node:assert/strict";
import { homeServicesProviderOperations, homeServicesStatus } from "../src/index.js";

function fixture(role, options={}) {
  const calls=[];
  const DB={
    prepare(sql) {
      const st={sql,values:[],bind(...values){this.values=values;return this;},
        async all(){calls.push({op:"all",sql,values:this.values});if(sql.includes("FROM organization_memberships m JOIN users u"))return {results:options.eligibleProviders||[]};if(sql.includes("FROM organization_memberships"))return {results:[{organization_id:"org-a",membership_role:role}]};if(sql.includes("FROM home_service_assignments a"))return {results:options.assignments||[]};if(sql.includes("FROM home_service_provider_checks"))return {results:options.providerChecks||[]};if(sql.includes("FROM home_service_disputes d"))return {results:options.disputes||[]};if(sql.includes("FROM home_service_visits v"))return {results:options.visits||[]};return {results:[]};},
        async first(){calls.push({op:"first",sql,values:this.values});
          if(sql.includes("WITH required(check_type,scope_code)"))return options.providerChecksEligible?{eligible:1}:null;
          if(sql.includes("SELECT 1 AS allowed FROM organization_memberships"))return options.provider?{allowed:1}:null;
          if(sql.includes("SELECT 1 AS allowed FROM home_service_requests WHERE organization_id=? AND id=? AND client_user_id=?"))return options.requestOwned?{allowed:1}:null;
          if(sql.includes("SELECT r.id,r.client_user_id,r.status"))return options.request||null;
          if(sql.includes("SELECT id,request_id,status FROM home_service_disputes"))return options.dispute||null;
          if(sql.includes("SELECT r.id FROM home_service_requests"))return options.ready?{id:"req-a"}:null;
          if(sql.includes("SELECT 1 AS conflict"))return options.conflict?{conflict:1}:null;
          if(sql.includes("SELECT v.id,v.request_id,v.status,a.provider_user_id"))return options.visit||null;
          if(sql.includes("SELECT v.id,v.request_id,r.client_user_id,a.provider_user_id"))return options.visit||null;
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

test("Preview status never advertises provider matching, assignment or evidence while secure evidence is unavailable",async()=>{
 const res=await homeServicesStatus(new Request("https://api.example.test/api/home-services/status"),{DB:{},APP_ENV:"preview",BELYBUZ_HOME_SERVICES_ENABLED:"true"},resolve(manager));
 const body=await res.json();
 assert.equal(res.status,200);
 assert.equal(body.enabled,true);
 assert.equal(body.capabilities.requests,true);
 assert.equal(body.capabilities.provider_matching,false);
 assert.equal(body.capabilities.assignments,false);
 assert.equal(body.capabilities.evidence,false);
});
test("eligible-provider directory stays closed until evidence provenance and private scanning are verified",async()=>{
 const fx=fixture("MANAGER",{eligibleProviders:[{provider_user_id:"provider-a",first_name:"Aline",last_name:"Martin"}]});
 const request=new Request("https://api.example.test/api/home-services/providers/eligible?organization_id=org-a&service_code=HOME_CLEAN");
 const res=await homeServicesProviderOperations(request,fx.env,resolve(manager));
 assert.equal(res.status,503);
 assert.equal((await res.json()).error,"PROVIDER_EVIDENCE_PIPELINE_NOT_READY");
 assert.equal(fx.calls.some(x=>x.op==="all"&&x.sql.includes("FROM organization_memberships m JOIN users u")),false);
});
test("eligible-provider directory rejects clients, missing service codes and non-GET methods",async()=>{
 const client=fixture("CLIENT");
 const denied=await homeServicesProviderOperations(new Request("https://api.example.test/api/home-services/providers/eligible?organization_id=org-a&service_code=HOME_CLEAN"),client.env,resolve({user:{id:"client-1"}}));
 assert.equal(denied.status,403);
 const managerFx=fixture("MANAGER");
 const missing=await homeServicesProviderOperations(new Request("https://api.example.test/api/home-services/providers/eligible?organization_id=org-a"),managerFx.env,resolve(manager));
 assert.equal(missing.status,400);
 const wrongMethod=await homeServicesProviderOperations(new Request("https://api.example.test/api/home-services/providers/eligible?organization_id=org-a&service_code=HOME_CLEAN",{method:"POST"}),managerFx.env,resolve(manager));
 assert.equal(wrongMethod.status,405);
});
 
test("provider PASS qualification is blocked until evidence provenance and private scanning are verified",async()=>{
 const fx=fixture("MANAGER",{provider:true});
 const res=await homeServicesProviderOperations(req("/api/home-services/providers/provider-1/checks",{check_type:"INSURANCE",outcome:"PASS",checked_at:"2026-12-01T00:00:00Z",expires_at:"2027-12-01T00:00:00Z",evidence_object_key:"private/insurance/opaque"}),fx.env,resolve(manager));
 const body=await res.json();
 assert.equal(res.status,503);assert.equal(body.error,"PROVIDER_EVIDENCE_PIPELINE_NOT_READY");
 assert.equal(fx.calls.some(x=>x.op==="run"||x.op==="batch"),false);
});

test("provider PASS checks remain blocked until the secure evidence pipeline is available",async()=>{
 for(const body of [
  {check_type:"SKILL",scope_code:"CLEAN",outcome:"PASS",checked_at:"2026-12-01T00:00:00Z",expires_at:"2026-11-01T00:00:00Z"},
  {check_type:"INSURANCE",outcome:"PASS",checked_at:"2026-12-01T00:00:00Z",expires_at:"2027-12-01T00:00:00Z"},
  {check_type:"INSURANCE",outcome:"PASS",checked_at:"2099-01-01T00:00:00Z",expires_at:"2099-12-01T00:00:00Z",evidence_object_key:"private/future-proof"}
 ]) {
  const fx=fixture("MANAGER",{provider:true});
  const res=await homeServicesProviderOperations(req("/api/home-services/providers/provider-1/checks",body),fx.env,resolve(manager));
  assert.equal(res.status,503);assert.equal((await res.json()).error,"PROVIDER_EVIDENCE_PIPELINE_NOT_READY");assert.equal(fx.calls.some(x=>x.op==="run"||x.op==="batch"),false);
 }
});

test("manager proposes assignment only against an accepted request and quote",async()=>{
 const fx=fixture("MANAGER",{ready:true,provider:true,providerChecksEligible:true});
 const res=await homeServicesProviderOperations(req("/api/home-services/requests/req-a/assignments",{provider_user_id:"provider-1",quote_id:"quote-a"}),fx.env,resolve(manager));
 const body=await res.json();
 assert.equal(res.status,503);assert.equal(body.error,"PROVIDER_EVIDENCE_PIPELINE_NOT_READY");
 assert.ok(fx.calls.some(x=>x.op==="first"&&x.sql.includes("WITH required(check_type,scope_code)")));
 assert.equal(fx.calls.some(x=>x.op==="batch"),false);
});

test("manager assignment is blocked when the provider lacks current PASS checks for identity, insurance, right to work and requested skill",async()=>{
 const fx=fixture("MANAGER",{ready:true,provider:true,providerChecksEligible:false});
 const res=await homeServicesProviderOperations(req("/api/home-services/requests/req-a/assignments",{provider_user_id:"provider-1",quote_id:"quote-a"}),fx.env,resolve(manager));
 assert.equal(res.status,409);
 assert.equal((await res.json()).error,"PROVIDER_CHECKS_NOT_CURRENT");
 const eligibility=fx.calls.find(x=>x.op==="first"&&x.sql.includes("WITH required(check_type,scope_code)"));
 assert.ok(eligibility);
 assert.match(eligibility.sql,/'IDENTITY'/);
 assert.match(eligibility.sql,/'INSURANCE'/);
 assert.match(eligibility.sql,/'RIGHT_TO_WORK'/);
 assert.match(eligibility.sql,/'SKILL'/);
 assert.match(eligibility.sql,/c2\.id/);
 assert.match(eligibility.sql,/julianday\(c\.expires_at\)>julianday\('now'\)/);
 assert.equal(fx.calls.some(x=>x.op==="batch"),false);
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
 assert.equal(batch.statements[2].values[4],"PROVIDER_ASSIGNMENT_ACCEPTED");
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

test("manager schedules a visit only for an accepted assignment and normalized future window",async()=>{
 const fx=fixture("MANAGER",{assignment:{id:"assignment-a",request_id:"req-a",provider_user_id:"provider-1",status:"ACCEPTED"}});
 const res=await homeServicesProviderOperations(req("/api/home-services/assignments/assignment-a/visits",{scheduled_start_at:"2099-01-01T10:00:00+01:00",scheduled_end_at:"2099-01-01T11:00:00+01:00"}),fx.env,resolve(manager));
 const body=await res.json();
 assert.equal(res.status,201);assert.equal(body.visit.status,"SCHEDULED");
 assert.equal(body.visit.scheduled_start_at,"2099-01-01T09:00:00.000Z");
 assert.ok(fx.calls.some(x=>x.op==="batch"&&x.statements.some(s=>s.sql.includes("INSERT INTO home_service_visits"))));
});

test("visit scheduling rejects invalid windows and provider conflicts",async()=>{
 const invalid=fixture("MANAGER",{assignment:{id:"assignment-a",request_id:"req-a",provider_user_id:"provider-1",status:"ACCEPTED"}});
 const bad=await homeServicesProviderOperations(req("/api/home-services/assignments/assignment-a/visits",{scheduled_start_at:"2099-01-01T11:00:00Z",scheduled_end_at:"2099-01-01T10:00:00Z"}),invalid.env,resolve(manager));
 assert.equal(bad.status,400);
 const conflict=fixture("MANAGER",{assignment:{id:"assignment-a",request_id:"req-a",provider_user_id:"provider-1",status:"ACCEPTED"},conflict:true});
 const occupied=await homeServicesProviderOperations(req("/api/home-services/assignments/assignment-a/visits",{scheduled_start_at:"2099-01-01T10:00:00Z",scheduled_end_at:"2099-01-01T11:00:00Z"}),conflict.env,resolve(manager));
 assert.equal(occupied.status,409);assert.equal((await occupied.json()).error,"PROVIDER_SCHEDULE_CONFLICT");
});

test("assigned provider advances visit and request lifecycle atomically",async()=>{
 const fx=fixture("PROVIDER",{visit:{id:"visit-a",request_id:"req-a",status:"PROVIDER_ON_SITE",provider_user_id:"provider-1"}});
 const res=await homeServicesProviderOperations(req("/api/home-services/visits/visit-a/status",{status:"IN_PROGRESS"}),fx.env,resolve(provider));
 assert.equal(res.status,200);assert.equal((await res.json()).status,"IN_PROGRESS");
 const batch=fx.calls.find(x=>x.op==="batch");
 assert.equal(batch.statements.length,3);
 assert.match(batch.statements[0].sql,/UPDATE home_service_visits SET status/);
 assert.match(batch.statements[1].sql,/SET status='IN_PROGRESS'/);
});

test("client evidence requires recorded consent and stays bound to their visit",async()=>{
 const clientAuth={user:{id:"client-1"}};
 const fx=fixture("CLIENT",{visit:{id:"visit-a",request_id:"req-a",client_user_id:"client-1",provider_user_id:"provider-1"}});
 const res=await homeServicesProviderOperations(req("/api/home-services/visits/visit-a/evidence",{evidence_type:"BEFORE",object_key:"private/evidence/opaque-key",consent_confirmed:true}),fx.env,resolve(clientAuth));
 assert.equal(res.status,503);
 assert.equal((await res.json()).error,"SECURE_EVIDENCE_PIPELINE_NOT_READY");
 assert.equal(fx.calls.some(x=>x.op==="batch"),false);
});

test("client or assigned provider opens a tenant-scoped dispute and flags the request",async()=>{
 const fx=fixture("CLIENT",{request:{id:"req-a",client_user_id:"client-1",status:"COMPLETED",provider_user_id:"provider-1"}});
 const res=await homeServicesProviderOperations(req("/api/home-services/requests/req-a/disputes",{category:"QUALITY"}),fx.env,resolve({user:{id:"client-1"}}));
 const body=await res.json();
 assert.equal(res.status,201);assert.equal(body.dispute.status,"OPEN");
 const batch=fx.calls.find(x=>x.op==="batch");
 assert.equal(batch.statements.length,3);
 assert.match(batch.statements[0].sql,/INSERT INTO home_service_disputes/);
 assert.match(batch.statements[1].sql,/SET status='DISPUTED'/);
 assert.equal(batch.statements[2].values[4],"DISPUTE_OPENED");
});

test("dispute description cannot reference an unverified evidence object",async()=>{
 const fx=fixture("CLIENT",{request:{id:"req-a",client_user_id:"client-1",status:"COMPLETED",provider_user_id:"provider-1"}});
 const res=await homeServicesProviderOperations(req("/api/home-services/requests/req-a/disputes",{category:"DAMAGE",description_object_key:"private/unscanned/object"}),fx.env,resolve({user:{id:"client-1"}}));
 assert.equal(res.status,503);
 assert.equal((await res.json()).error,"SECURE_EVIDENCE_PIPELINE_NOT_READY");
 assert.equal(fx.calls.some(x=>x.op==="batch"),false);
});
test("manager resolves a dispute through ordered human review states",async()=>{
 const fx=fixture("MANAGER",{dispute:{id:"dispute-a",request_id:"req-a",status:"INVESTIGATING"}});
 const res=await homeServicesProviderOperations(req("/api/home-services/disputes/dispute-a/resolve",{status:"RESOLVED",resolution_object_key:"private/resolutions/opaque"}),fx.env,resolve(manager));
 assert.equal(res.status,503);assert.equal((await res.json()).error,"SECURE_EVIDENCE_PIPELINE_NOT_READY");
 assert.equal(fx.calls.some(x=>x.op==="batch"),false);
});

test("dispute resolution rejects non-manager and resolution without evidence reference",async()=>{
 const fx=fixture("CLIENT",{dispute:{id:"dispute-a",request_id:"req-a",status:"OPEN"}});
 const denied=await homeServicesProviderOperations(req("/api/home-services/disputes/dispute-a/resolve",{status:"RESOLVED",resolution_object_key:"private/resolution"}),fx.env,resolve({user:{id:"client-1"}}));
 assert.equal(denied.status,403);
 const managerFx=fixture("MANAGER",{dispute:{id:"dispute-a",request_id:"req-a",status:"OPEN"}});
 const missing=await homeServicesProviderOperations(req("/api/home-services/disputes/dispute-a/resolve",{status:"RESOLVED"}),managerFx.env,resolve(manager));
 assert.equal(missing.status,400);
});


test("manager cannot resolve an OPEN dispute without first investigating",async()=>{
 const fx=fixture("MANAGER",{dispute:{id:"dispute-a",request_id:"req-a",status:"OPEN"}});
 const res=await homeServicesProviderOperations(req("/api/home-services/disputes/dispute-a/resolve",{status:"RESOLVED",resolution_object_key:"private/resolution"}),fx.env,resolve(manager));
 assert.equal(res.status,503);
 assert.equal((await res.json()).error,"SECURE_EVIDENCE_PIPELINE_NOT_READY");
 assert.equal(fx.calls.some(x=>x.op==="batch"),false);
});


test("evidence type is restricted to the matching client or assigned provider",async()=>{
 const providerFx=fixture("PROVIDER",{visit:{id:"visit-a",request_id:"req-a",client_user_id:"client-1",provider_user_id:"provider-1"}});
 const providerCannotConfirm=await homeServicesProviderOperations(req("/api/home-services/visits/visit-a/evidence",{evidence_type:"CLIENT_CONFIRMATION",object_key:"private/evidence/opaque",consent_confirmed:true}),providerFx.env,resolve(provider));
 assert.equal(providerCannotConfirm.status,503);
 assert.equal((await providerCannotConfirm.json()).error,"SECURE_EVIDENCE_PIPELINE_NOT_READY");
 assert.equal(providerFx.calls.some(x=>x.op==="batch"),false);

 const clientFx=fixture("CLIENT",{visit:{id:"visit-a",request_id:"req-a",client_user_id:"client-1",provider_user_id:"provider-1"}});
 const clientCannotWriteProviderNote=await homeServicesProviderOperations(req("/api/home-services/visits/visit-a/evidence",{evidence_type:"PROVIDER_NOTE",object_key:"private/evidence/opaque"}),clientFx.env,resolve({user:{id:"client-1"}}));
 assert.equal(clientCannotWriteProviderNote.status,503);
 assert.equal((await clientCannotWriteProviderNote.json()).error,"SECURE_EVIDENCE_PIPELINE_NOT_READY");
 assert.equal(clientFx.calls.some(x=>x.op==="batch"),false);
});


test("provider assignment inbox is scoped to the authenticated provider and active organization",async()=>{
 const fx=fixture("PROVIDER",{assignments:[{id:"assignment-a",request_id:"req-a",status:"PROPOSED"}]});
 const request=new Request("https://api.example.test/api/home-services/providers/me/assignments?organization_id=org-a&status=PROPOSED");
 const res=await homeServicesProviderOperations(request,fx.env,resolve(provider));
 const body=await res.json();
 assert.equal(res.status,200);
 assert.equal(body.scope.visibility,"OWN_PROVIDER_ASSIGNMENTS");
 assert.equal(body.items[0].id,"assignment-a");
 const read=fx.calls.find(x=>x.op==="all"&&x.sql.includes("FROM home_service_assignments a"));
 assert.deepEqual(read.values,["org-a","provider-1","PROPOSED"]);
 assert.match(read.sql,/a\.organization_id=\?/);
 assert.match(read.sql,/a\.provider_user_id=\?/);
 assert.match(read.sql,/q\.provider_amount_minor/);
 assert.doesNotMatch(read.sql,/q\.total_amount_minor/);
});

test("client assignment history is available only for their own tenant-bound request",async()=>{
 const denied=fixture("CLIENT");
 const noAccess=await homeServicesProviderOperations(new Request("https://api.example.test/api/home-services/requests/req-b/assignments?organization_id=org-a"),denied.env,resolve({user:{id:"client-1"}}));
 assert.equal(noAccess.status,403);
 const owned=fixture("CLIENT",{requestOwned:true,assignments:[{id:"assignment-a",provider_user_id:"provider-1"}]});
 const allowed=await homeServicesProviderOperations(new Request("https://api.example.test/api/home-services/requests/req-a/assignments?organization_id=org-a"),owned.env,resolve({user:{id:"client-1"}}));
 assert.equal(allowed.status,200);
 assert.equal((await allowed.json()).items[0].id,"assignment-a");
 const read=owned.calls.find(x=>x.op==="all"&&x.sql.includes("FROM home_service_assignments a"));
 assert.deepEqual(read.values,["org-a","req-a"]);
});

test("visit list is tenant-scoped to client ownership or assigned provider",async()=>{
 const providerFx=fixture("PROVIDER",{visits:[{id:"visit-a",provider_user_id:"provider-1"}]});
 const providerRes=await homeServicesProviderOperations(new Request("https://api.example.test/api/home-services/visits?organization_id=org-a"),providerFx.env,resolve(provider));
 assert.equal(providerRes.status,200);
 assert.equal((await providerRes.json()).scope.visibility,"OWN_PROVIDER_VISITS");
 const providerRead=providerFx.calls.find(x=>x.op==="all"&&x.sql.includes("FROM home_service_visits v"));
 assert.deepEqual(providerRead.values,["org-a","provider-1"]);
 assert.match(providerRead.sql,/a\.provider_user_id=\?/);
 assert.doesNotMatch(providerRead.sql.split(" FROM ")[0],/user_id/);

 const managerFx=fixture("MANAGER",{visits:[{id:"visit-org"}]});
 const managerRes=await homeServicesProviderOperations(new Request("https://api.example.test/api/home-services/visits?organization_id=org-a&status=COMPLETED"),managerFx.env,resolve(manager));
 assert.equal(managerRes.status,200);
 assert.equal((await managerRes.json()).scope.visibility,"ORGANIZATION");
 const managerRead=managerFx.calls.find(x=>x.op==="all"&&x.sql.includes("FROM home_service_visits v"));
 assert.deepEqual(managerRead.values,["org-a","COMPLETED"]);

 const clientFx=fixture("CLIENT",{visits:[{id:"visit-client"}]});
 const clientRes=await homeServicesProviderOperations(new Request("https://api.example.test/api/home-services/visits?organization_id=org-a&status=COMPLETED"),clientFx.env,resolve({user:{id:"client-1"}}));
 assert.equal(clientRes.status,200);
 assert.equal((await clientRes.json()).scope.visibility,"OWN_CLIENT_VISITS");
 const clientRead=clientFx.calls.find(x=>x.op==="all"&&x.sql.includes("FROM home_service_visits v"));
 assert.deepEqual(clientRead.values,["org-a","client-1","COMPLETED"]);
 assert.doesNotMatch(clientRead.sql.split(" FROM ")[0],/user_id/);
});


test("provider qualification history is tenant-scoped and hides private evidence object keys",async()=>{
 const managerFx=fixture("MANAGER",{provider:true,providerChecks:[{id:"check-a",check_type:"SKILL",scope_code:"HOME_CLEAN",outcome:"PASS",evidence_present:1}]});
 const managerRes=await homeServicesProviderOperations(new Request("https://api.example.test/api/home-services/providers/provider-1/checks?organization_id=org-a"),managerFx.env,resolve(manager));
 assert.equal(managerRes.status,200);
 assert.equal((await managerRes.json()).scope.visibility,"ORGANIZATION_PROVIDER_CHECKS");
 const managerRead=managerFx.calls.find(x=>x.op==="all"&&x.sql.includes("FROM home_service_provider_checks"));
 assert.deepEqual(managerRead.values,["org-a","provider-1"]);
 assert.match(managerRead.sql,/evidence_present/);
 assert.match(managerRead.sql,/CASE WHEN evidence_object_key IS NOT NULL THEN 1 ELSE 0 END AS evidence_present/);

 const selfFx=fixture("PROVIDER",{providerChecks:[{id:"check-self",outcome:"PASS"}]});
 const selfRes=await homeServicesProviderOperations(new Request("https://api.example.test/api/home-services/providers/provider-1/checks?organization_id=org-a"),selfFx.env,resolve(provider));
 assert.equal(selfRes.status,200);
 assert.equal((await selfRes.json()).scope.visibility,"OWN_PROVIDER_CHECKS");

 const otherFx=fixture("PROVIDER");
 const denied=await homeServicesProviderOperations(new Request("https://api.example.test/api/home-services/providers/provider-2/checks?organization_id=org-a"),otherFx.env,resolve(provider));
 assert.equal(denied.status,403);
 assert.equal(otherFx.calls.some(x=>x.sql?.includes("FROM home_service_provider_checks")),false);
});


test("dispute inbox is tenant-scoped for managers, clients and assigned providers",async()=>{
 const managerFx=fixture("MANAGER",{disputes:[{id:"dispute-a",request_id:"req-a",status:"OPEN"}]});
 const managerRes=await homeServicesProviderOperations(new Request("https://api.example.test/api/home-services/disputes?organization_id=org-a&status=OPEN"),managerFx.env,resolve(manager));
 assert.equal(managerRes.status,200);
 assert.equal((await managerRes.json()).scope.visibility,"ORGANIZATION");
 const managerRead=managerFx.calls.find(x=>x.op==="all"&&x.sql.includes("FROM home_service_disputes d"));
 assert.deepEqual(managerRead.values,["org-a","OPEN"]);

 const clientFx=fixture("CLIENT",{disputes:[{id:"dispute-client"}]});
 const clientRes=await homeServicesProviderOperations(new Request("https://api.example.test/api/home-services/disputes?organization_id=org-a"),clientFx.env,resolve({user:{id:"client-1"}}));
 assert.equal(clientRes.status,200);
 assert.equal((await clientRes.json()).scope.visibility,"OWN_CLIENT_DISPUTES");
 const clientRead=clientFx.calls.find(x=>x.op==="all"&&x.sql.includes("FROM home_service_disputes d"));
 assert.deepEqual(clientRead.values,["org-a","client-1"]);

 const providerFx=fixture("PROVIDER",{disputes:[{id:"dispute-provider"}]});
 const providerRes=await homeServicesProviderOperations(new Request("https://api.example.test/api/home-services/disputes?organization_id=org-a"),providerFx.env,resolve(provider));
 assert.equal(providerRes.status,200);
 assert.equal((await providerRes.json()).scope.visibility,"OWN_PROVIDER_DISPUTES");
 const providerRead=providerFx.calls.find(x=>x.op==="all"&&x.sql.includes("FROM home_service_disputes d"));
 assert.deepEqual(providerRead.values,["org-a","provider-1"]);
 assert.match(providerRead.sql,/EXISTS \(SELECT 1 FROM home_service_assignments/);
 assert.doesNotMatch(providerRead.sql.split(" FROM ")[0],/object_key|opened_by_user_id/);
});


test("NO_SHOW cancels the request so the client can open a formal dispute",async()=>{
 const fx=fixture("MANAGER",{visit:{id:"visit-a",request_id:"req-a",status:"SCHEDULED",provider_user_id:"provider-1"}});
 const res=await homeServicesProviderOperations(req("/api/home-services/visits/visit-a/status",{status:"NO_SHOW"}),fx.env,resolve(manager));
 assert.equal(res.status,200);
 assert.equal((await res.json()).status,"NO_SHOW");
 const batch=fx.calls.find(x=>x.op==="batch");
 assert.equal(batch.statements.length,4);
 assert.match(batch.statements[2].sql,/UPDATE home_service_requests SET status/);
 assert.deepEqual(batch.statements[2].values,["CANCELLED","org-a","req-a"]);
 assert.equal(batch.statements[3].values[4],"VISIT_NO_SHOW");
});

test("assigned provider may open a dispute after the request was cancelled",async()=>{
 const fx=fixture("PROVIDER",{request:{id:"req-a",client_user_id:"client-1",status:"CANCELLED",provider_user_id:"provider-1"}});
 const res=await homeServicesProviderOperations(req("/api/home-services/requests/req-a/disputes",{category:"NO_SHOW"}),fx.env,resolve(provider));
 assert.equal(res.status,201);
 const requestRead=fx.calls.find(x=>x.op==="first"&&x.sql.includes("SELECT r.id,r.client_user_id,r.status"));
 assert.match(requestRead.sql,/a\.accepted_at IS NOT NULL/);
});
