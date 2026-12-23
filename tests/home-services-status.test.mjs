import test from "node:test";
import assert from "node:assert/strict";
import { homeServicesStatus } from "../src/index.js";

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
    { DB:{}, BELYBUZ_ENVIRONMENT:"PRODUCTION", BELYBUZ_HOME_SERVICES_ENABLED:"true" },
    { DB:{}, BELYBUZ_ENVIRONMENT:"PREVIEW", BELYBUZ_HOME_SERVICES_ENABLED:"false" }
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
    { DB:{}, BELYBUZ_ENVIRONMENT:"PREVIEW", BELYBUZ_HOME_SERVICES_ENABLED:"true" },
    session(authenticated)
  );
  const payload=await response.json();
  assert.equal(response.status,200);
  assert.equal(payload.enabled,true);
  assert.equal(payload.environment,"PREVIEW");
  assert.deepEqual(payload.capabilities,{
    requests:true,provider_checks:true,quotes:true,assignments:true,visits:true,evidence:true,disputes:true,payments:false
  });
  assert.equal(payload.safety.preview_only,true);
  assert.equal(payload.safety.human_review_required,true);
});

test("Home Services status reports missing database binding as unavailable", async () => {
  const response=await homeServicesStatus(new Request("https://api.example.test/api/home-services/status"),{},session(authenticated));
  assert.equal(response.status,503);
  assert.equal((await response.json()).error,"DATABASE_UNAVAILABLE");
});
