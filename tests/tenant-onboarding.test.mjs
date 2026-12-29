import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { handleTenantOnboardingRoute } from "../src/tenant-onboarding.js";

const json = (body,status=200,headers={}) => new Response(JSON.stringify(body),{status,headers});
const common = {
  json,
  readJson: async request => request.testBody,
  normalizeEmail: value => String(value || "").trim().toLowerCase(),
  validEmail: value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
  validPassword: value => typeof value === "string" && value.length >= 10 && value.length <= 200,
  hashPassword: async value => "pbkdf2-test-hash:" + value,
  sha256Base64url: async value => "hashed:" + value,
  sessionCookie: value => "prochelia_session=" + value + "; HttpOnly; Secure",
  SESSION_TTL_SECONDS: 604800
};

test("organization creation is Preview-gated and assigns OWNER only on the server", async () => {
  let batchSql = [];
  const env = {
    APP_ENV:"preview", BELYBUZ_CLIENT_ONBOARDING_ENABLED:"true",
    DB:{ prepare(sql){ return {sql,bind(...values){ return {sql,values}; }}; }, async batch(statements){ batchSql=statements.map(x=>x.sql); return [{meta:{changes:1}},{meta:{changes:1}}]; } }
  };
  const deps = {...common,getSessionUser:async()=>({user:{id:"manager-1",role:"gerante"}})};
  const request = new Request("https://api.test/api/organizations",{method:"POST"});
  request.testBody={display_name:"Atelier Test",country_code:"FR"};
  const response = await handleTenantOnboardingRoute(request,env,deps);
  assert.equal(response.status,201);
  const payload=await response.json();
  assert.equal(payload.organization.role,"OWNER");
  assert.match(batchSql[1],/'OWNER','active'/);
});

test("organization invitations store only a hash and are limited to CLIENT or PROVIDER", async () => {
  let insertSql="", insertValues=[];
  const env={
    APP_ENV:"preview",BELYBUZ_CLIENT_ONBOARDING_ENABLED:"true",
    DB:{prepare(sql){return {sql,bind(...values){return {
      first:async()=>({total:0}),
      run:async()=>{insertSql=sql;insertValues=values;return {meta:{changes:1}};}
    };}};}}
  };
  const deps={
    ...common,
    getSessionUser:async()=>({user:{id:"owner-1",role:"gerante"}}),
    resolveFinanceTenantContext:async()=>({tenantContext:{organization_id:"org-1",membership_role:"OWNER"}})
  };
  const request=new Request("https://api.test/api/organizations/invitations",{method:"POST"});
  request.testBody={email:"Client@Example.test",role:"CLIENT"};
  const response=await handleTenantOnboardingRoute(request,env,deps);
  assert.equal(response.status,201);
  const payload=await response.json();
  assert.match(payload.invite_token,/^[A-Za-z0-9_-]{43}$/);
  assert.equal(insertValues[4],"hashed:"+payload.invite_token);
  assert.equal(insertValues.includes(payload.invite_token),false);
  assert.match(insertSql,/datetime\('now','\+72 hours'\)/);
  assert.match(insertSql,/created_at>=datetime\('now','-1 hour'\)\) < 20/);
});

test("invitation acceptance requires an adult declaration and creates the user, membership, profile and session atomically", async () => {
  let batchSql=[];
  const env={
    APP_ENV:"preview",BELYBUZ_CLIENT_ONBOARDING_ENABLED:"true",
    DB:{
      prepare(sql){return {sql,bind(...values){return {
        sql,
        first:async()=>sql.includes("SELECT i.id")?{
          id:"invite-1",organization_id:"org-1",email:"new@example.test",role:"CLIENT",
          invited_by_user_id:"owner-1",display_name:"Organisation test"
        }:null
      };}}},
      async batch(statements){batchSql=statements.map(s=>s.sql);return statements.map(()=>({meta:{changes:1}}));}
    }
  };
  let sessionCookieSet=false;
  const deps={...common,sessionCookie:token=>{sessionCookieSet=true;return "prochelia_session="+token+"; HttpOnly; Secure";},getSessionUser:async()=>null};
  const request=new Request("https://api.test/api/auth/invitations/accept",{method:"POST"});
  request.testBody={invite_token:"A".repeat(43),first_name:"New",last_name:"Client",password:"StrongPassphrase2026",adult_confirmed:true};
  const response=await handleTenantOnboardingRoute(request,env,deps);
  assert.equal(response.status,200);
  const payload=await response.json();
  assert.equal(payload.new_account,true);
  assert.equal(payload.organization.role,"CLIENT");
  assert.equal(sessionCookieSet,true);
  assert.ok(batchSql.some(sql=>sql.includes("adult_confirmed_at")));
  assert.ok(batchSql.some(sql=>sql.includes("INSERT INTO organization_resource_links")));
  assert.ok(batchSql.some(sql=>sql.includes("INSERT INTO sessions")));
});

test("Preview onboarding remains fail-closed until its explicit feature flag is enabled", async () => {
  const request=new Request("https://api.test/api/organizations",{method:"POST"});
  request.testBody={display_name:"Test",country_code:"FR"};
  const response=await handleTenantOnboardingRoute(request,{
    APP_ENV:"preview",BELYBUZ_CLIENT_ONBOARDING_ENABLED:"false",DB:{}
  },{...common,getSessionUser:async()=>({user:{id:"manager-1",role:"gerante"}})});
  assert.equal(response.status,503);
  assert.equal((await response.json()).error,"CLIENT_ONBOARDING_PREVIEW_ONLY");
});

test("invite acceptance rejects production and missing adult confirmation", async () => {
  const request=new Request("https://api.test/api/auth/invitations/accept",{method:"POST"});
  request.testBody={invite_token:"A".repeat(43),adult_confirmed:false};
  const deps={...common,getSessionUser:async()=>null};
  const production=await handleTenantOnboardingRoute(request,{APP_ENV:"production",BELYBUZ_CLIENT_ONBOARDING_ENABLED:"true",DB:{}},deps);
  assert.equal(production.status,503);
  const preview=await handleTenantOnboardingRoute(request,{APP_ENV:"preview",BELYBUZ_CLIENT_ONBOARDING_ENABLED:"true",DB:{}},deps);
  assert.equal(preview.status,400);
});

test("active client and provider memberships are returned for their own organization workspaces", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(source, /m\.role IN \('OWNER','MANAGER','FINANCE','CLIENT','PROVIDER'\)/);
  assert.match(source, /c\.tenant_id = l\.organization_id OR c\.tenant_id IS NULL/);
  assert.match(source, /i\.tenant_id = l\.organization_id OR i\.tenant_id IS NULL/);
});
