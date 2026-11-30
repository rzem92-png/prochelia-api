import test from "node:test";
import assert from "node:assert/strict";
import { handleV7Route } from "../src/v7-routes.js";
import worker from "../src/index.js";
import { directoryList } from "../src/index.js";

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

test("consolidated schema initialization is skipped before auth on manager-only GET routes", async () => {
  const statements=[];
  const env={DB:{prepare(sql){statements.push(sql);return {bind(){return this;},async first(){return null;},async all(){return {results:[]};},async run(){return {success:true};}};}}};
  const protectedRequests=[["GET","/api/ops/dashboard"],["GET","/api/journal"],["GET","/api/finance/summary"],["GET","/api/metiers"],["POST","/api/cases"],["POST","/api/cases/approve"]];
  for(const [method,path] of protectedRequests){
    const response=await worker.fetch(new Request("https://example.test"+path,{method,headers:{origin:"https://56b01f85.prochelia.pages.dev","content-type":"application/json"},body:method==="POST"?"{}":undefined}),env);
    assert.equal(response.status,401,path);
    assert.equal((await response.json()).error,"UNAUTHENTICATED",path);
  }
  const consolidatedTables = /(?:platform_settings|business_profiles|métier_catalog|metier_suggestions|pricing_policies|pricing_quotes|operational_cases|case_actions|copilot_log|activity_journal|commercial_tasks|recruitment_tasks|complaints|accounting_ledger|business_expenses|notification_outbox|compliance_events|promotions|promotion_recommendations|commercial_events|market_signals|client_value_scores|strategic_alerts|action_outbox|copilot_briefings|loyalty_events|loyalty_balances|quality_events|b2b_leads|capacity_snapshots|finance_forecasts|system_checks)/i;
  assert.equal(statements.some(sql=>/^\s*CREATE\s+(TABLE|INDEX)/i.test(sql) && consolidatedTables.test(sql)),false,"unauthenticated requests must not initialize consolidated business tables or indexes");
});

test("public consolidated info endpoint does not trigger business-schema DDL", async () => {
  const statements=[];
  const env={DB:{prepare(sql){statements.push(sql);return {bind(){return this;},async first(){return null;},async all(){return {results:[]};},async run(){return {success:true};}};}}};
  const response=await worker.fetch(new Request("https://example.test/api/consolidated/info",{method:"GET"}),env);
  assert.equal(response.status,200);
  assert.equal((await response.json()).ok,true);
  assert.equal(statements.some(sql=>/^\s*CREATE\s+(TABLE|INDEX)/i.test(sql)),false);
});

test("authenticated client is denied manager-only consolidated routes before DDL", async () => {
  const statements=[];
  const sessionRow={id:"client-1",role:"client",email:"client@example.test",first_name:"Test",last_name:"Client",phone:null,status:"active",created_at:null,updated_at:null,session_id:"session-1"};
  const env={DB:{prepare(sql){statements.push(sql);return {bind(){return this;},async first(){if(sql.includes("FROM sessions s"))return sessionRow;if(sql.includes("FROM security_rate_limits"))return {request_count:0};return null;},async all(){return {results:[]};},async run(){return {success:true,meta:{changes:0}};}};}}};
  const cookie="prochelia_session=test-session-token";
  const requests=[
    ["GET","/api/ops/dashboard"],
    ["GET","/api/journal"],
    ["GET","/api/finance/summary"],
    ["POST","/api/metiers/suggest"],
    ["POST","/api/settings/phase"],
    ["POST","/api/cases/approve"]
  ];
  for(const [method,path] of requests){
    const response=await worker.fetch(new Request("https://example.test"+path,{method,headers:{cookie,"content-type":"application/json",origin:"https://56b01f85.prochelia.pages.dev"},body:method==="POST"?"{}":undefined}),env);
    assert.equal(response.status,403,`${path}: ${JSON.stringify(await response.clone().json())}`);
    assert.equal((await response.json()).error,"FORBIDDEN",path);
  }
  const consolidatedTables = /(?:platform_settings|business_profiles|métier_catalog|metier_suggestions|pricing_policies|pricing_quotes|operational_cases|case_actions|copilot_log|activity_journal|commercial_tasks|recruitment_tasks|complaints|accounting_ledger|business_expenses|notification_outbox|compliance_events|promotions|promotion_recommendations|commercial_events|market_signals|client_value_scores|strategic_alerts|action_outbox|copilot_briefings|loyalty_events|loyalty_balances|quality_events|b2b_leads|capacity_snapshots|finance_forecasts|system_checks)/i;
  assert.equal(statements.some(sql=>/^\s*CREATE\s+(TABLE|INDEX)/i.test(sql) && consolidatedTables.test(sql)),false,"authenticated but unauthorized clients must not initialize consolidated business schema");
});


test("V13.9 operational routes do not initialize operational schema before authentication", async () => {
  const statements=[];
  const env={DB:{prepare(sql){statements.push(sql);return {bind(){return this;},async first(){return null;},async all(){return {results:[]};},async run(){return {success:true,meta:{changes:0}};}};}}};
  const requests=[
    ["GET","/api/copilot/briefing"],
    ["GET","/api/capacity/dashboard"],
    ["GET","/api/system/audit"],
    ["POST","/api/ops/case/execute"],
    ["POST","/api/ops/outbox/process"],
    ["POST","/api/clients/score"],
    ["POST","/api/loyalty/update"],
    ["POST","/api/quality"],
    ["POST","/api/finance/forecast"]
  ];
  for(const [method,path] of requests){
    const response=await worker.fetch(new Request("https://example.test"+path,{method,headers:{origin:"https://56b01f85.prochelia.pages.dev","content-type":"application/json"},body:method==="POST"?"{}":undefined}),env);
    assert.equal(response.status,401,path);
    assert.equal((await response.json()).error,"UNAUTHENTICATED",path);
  }
  const operationalTables=/(?:action_outbox|client_value_scores|loyalty_events|loyalty_balances|quality_events|capacity_snapshots|finance_forecasts|copilot_briefings|system_checks)/i;
  assert.equal(statements.some(sql=>/^\s*CREATE\s+(TABLE|INDEX)/i.test(sql)&&operationalTables.test(sql)),false,"unauthenticated requests must not initialize operational tables or indexes");
});


test("strategic routes do not initialize schema before authentication", async () => {
  const statements=[];
  const env={DB:{prepare(sql){statements.push(sql);return {bind(){return this;},async first(){return null;},async all(){return {results:[]};},async run(){return {success:true,meta:{changes:0}};}};}}};
  const requests=[
    ["GET","/api/strategic/dashboard"],
    ["GET","/api/strategic/promotions"],
    ["POST","/api/strategic/promotions/recommend"],
    ["POST","/api/strategic/promotions"],
    ["POST","/api/strategic/promotions/activate"]
  ];
  for(const [method,path] of requests){
    const response=await worker.fetch(new Request("https://example.test"+path,{method,headers:{origin:"https://56b01f85.prochelia.pages.dev","content-type":"application/json"},body:method==="POST"?"{}":undefined}),env);
    assert.equal(response.status,401,path);
    assert.equal((await response.json()).error,"UNAUTHENTICATED",path);
  }
  const strategicTables=/(?:promotions|promotion_recommendations|promotion_events|commercial_events|market_signals|client_value_scores|strategic_alerts)/i;
  assert.equal(statements.some(sql=>/^\s*CREATE\s+(TABLE|INDEX)/i.test(sql)&&strategicTables.test(sql)),false,"unauthenticated requests must not initialize strategic tables or indexes");
});


test("public brand identity and UI config endpoints do not trigger schema DDL", async () => {
  const statements=[];
  const env={DB:{prepare(sql){statements.push(sql);return {bind(){return this;},async first(){if(sql.includes("brand_identity"))throw new Error("no such table");return null;},async all(){if(sql.includes("brand_assets"))throw new Error("no such table");return {results:[]};},async run(){return {success:true,meta:{changes:0}};}};}}};
  for(const path of ["/api/brand/identity","/api/ui/config"]){
    const response=await worker.fetch(new Request("https://example.test"+path,{method:"GET"}),env);
    assert.equal(response.status,200,path);
    assert.equal((await response.json()).ok,true,path);
  }
  assert.equal(statements.some(sql=>/^\s*CREATE\s+(TABLE|INDEX)/i.test(sql)),false,"public GET endpoints must remain read-only and must not initialize schemas");
});


test("V14 operational route method mismatches do not initialize schema", async () => {
  const statements=[];
  const env={DB:{prepare(sql){statements.push(sql);return {bind(){return this;},async first(){return null;},async all(){return {results:[]};},async run(){return {success:true,meta:{changes:0}};}};}}};
  const requests=[
    ["GET","/api/ops/case/execute"],
    ["GET","/api/ops/outbox/process"],
    ["POST","/api/copilot/briefing"],
    ["GET","/api/clients/score"],
    ["GET","/api/loyalty/update"],
    ["GET","/api/quality"],
    ["POST","/api/capacity/dashboard"],
    ["GET","/api/finance/forecast"],
    ["POST","/api/system/audit"]
  ];
  for(const [method,path] of requests){
    const response=await worker.fetch(new Request("https://example.test"+path,{method,headers:{origin:"https://56b01f85.prochelia.pages.dev","content-type":"application/json"},body:method==="POST"?"{}":undefined}),env);
    assert.notEqual(response.status,500,path+" must not fail by attempting schema DDL before method validation");
  }
  const operationalTables=/(?:action_outbox|client_value_scores|loyalty_events|loyalty_balances|quality_events|capacity_snapshots|finance_forecasts|copilot_briefings|system_checks)/i;
  assert.equal(statements.some(sql=>/^\\s*CREATE\\s+(TABLE|INDEX)/i.test(sql)&&operationalTables.test(sql)),false,"method mismatch must not initialize operational schema");
});
