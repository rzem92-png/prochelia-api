import test from "node:test";
import assert from "node:assert/strict";
import worker, { homeServicesStatus } from "../src/index.js";

const authenticated = { user:{ id:"preview-user" } };
const session = auth => async () => auth;

test("Home Services status requires an authenticated session", async () => {
  const response = await homeServicesStatus(new Request("https://api.example.test/api/home-services/status"), { DB:{} }, async()=>null);
  assert.equal(response.status,401);
  assert.equal((await response.json()).error,"UNAUTHENTICATED");
});

test("Home Services status fails closed without explicit Preview environment and feature flag", async () => {
  for (const env of [
    { DB:{}, BELYBUZ_HOME_SERVICES_ENABLED:"true" },
    { DB:{}, APP_ENV:"production", BELYBUZ_ENVIRONMENT:"PREVIEW", BELYBUZ_HOME_SERVICES_ENABLED:"true" },
    { DB:{}, BELYBUZ_ENVIRONMENT:"PREVIEW", BELYBUZ_HOME_SERVICES_ENABLED:"true" },
    { DB:{}, APP_ENV:"production", BELYBUZ_HOME_SERVICES_ENABLED:"true" },
    { DB:{}, APP_ENV:"preview", BELYBUZ_HOME_SERVICES_ENABLED:"false" }
  ]) {
    const response=await homeServicesStatus(new Request("https://api.example.test/api/home-services/status"),env,session(authenticated));
    const payload=await response.json();
    assert.equal(response.status,200);
    assert.equal(payload.enabled,false);
    assert.equal(payload.safety.production_payments,false);
  }
});

test("Home Services status opens only when both Preview gates are explicitly true", async () => {
  const response=await homeServicesStatus(
    new Request("https://api.example.test/api/home-services/status"),
    { DB:{}, APP_ENV:"preview", BELYBUZ_HOME_SERVICES_ENABLED:"true" },
    session(authenticated)
  );
  const payload=await response.json();
  assert.equal(response.status,200);
  assert.equal(payload.enabled,true);
  assert.equal(payload.environment,"PREVIEW");
  assert.deepEqual(payload.capabilities,{
    requests:true,provider_checks:false,provider_matching:false,quotes:true,assignments:false,visits:true,evidence:false,disputes:true,payments:false
  });
  assert.equal(payload.safety.preview_only,true);
  assert.equal(payload.safety.human_review_required,true);
});

test("Home Services status reports missing database binding as unavailable", async () => {
  const response=await homeServicesStatus(new Request("https://api.example.test/api/home-services/status"),{},session(authenticated));
  assert.equal(response.status,503);
  assert.equal((await response.json()).error,"DATABASE_UNAVAILABLE");
});


test("Worker blocks direct Home Services business routes outside explicit Preview before auth", async () => {
  const response=await worker.fetch(new Request("https://api.example.test/api/home-services/requests"),{DB:{},APP_ENV:"production",BELYBUZ_HOME_SERVICES_ENABLED:"true"});
  assert.equal(response.status,503);
  assert.equal((await response.json()).error,"HOME_SERVICES_PREVIEW_ONLY");
});

test("Worker recognizes the canonical APP_ENV=preview binding for gated routes", async () => {
  const response=await worker.fetch(new Request("https://api.example.test/api/home-services/requests"),{DB:{},APP_ENV:"preview",BELYBUZ_HOME_SERVICES_ENABLED:"true"});
  assert.equal(response.status,401);
  assert.equal((await response.json()).error,"UNAUTHENTICATED");
});


test("Worker dispatches tenant-scoped visit and provider assignment read routes behind Preview gate", async () => {
  for (const path of ["/api/home-services/visits", "/api/home-services/disputes", "/api/home-services/providers/me/assignments", "/api/home-services/providers/provider-1/checks"]) {
    const response=await worker.fetch(new Request("https://api.example.test"+path),{DB:{},APP_ENV:"preview",BELYBUZ_HOME_SERVICES_ENABLED:"true"});
    assert.equal(response.status,401,path);
    assert.equal((await response.json()).error,"UNAUTHENTICATED",path);
  }
});
