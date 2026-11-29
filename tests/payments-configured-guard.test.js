import test from "node:test";
import assert from "node:assert/strict";
import { paymentsConfigured } from "../src/index.js";
import { readFile } from "node:fs/promises";
const source=await readFile(new URL("../src/index.js",import.meta.url),"utf8");

test("provider name and webhook secret alone never enable payments", () => {
  assert.equal(paymentsConfigured({
    PAYMENT_PROVIDER: "stripe",
    PAYMENT_WEBHOOK_SECRET: "configured-test-secret"
  }), false);
});

test("payments remain disabled when configuration is absent or partial", () => {
  assert.equal(paymentsConfigured({}), false);
  assert.equal(paymentsConfigured({ PAYMENT_PROVIDER: "stripe" }), false);
  assert.equal(paymentsConfigured({ PAYMENT_WEBHOOK_SECRET: "configured-test-secret" }), false);
});

test("disabled payment routes fail before runtime schema creation or request-body reads",()=>{
  const routes=["paymentOnboard","createMissionPayment","payoutRequest","openPaymentDispute"];
  for(const name of routes){
    const start=source.indexOf("async function "+name);
    const end=source.indexOf("\nasync function ",start+10);
    const body=source.slice(start,end);
    const guard=body.indexOf("if(!paymentsConfigured(env))");
    assert.ok(guard>=0,name+" must have an early PSP guard");
    assert.ok(guard<body.indexOf("paymentSchemaGate(env)"),name+" guard must precede DDL");
    assert.ok(guard<body.indexOf("readJson(request)"),name+" guard must precede body reads");
  }
  const status=source.slice(source.indexOf("async function paymentStatus"),source.indexOf("\nasync function ",source.indexOf("async function paymentStatus")+10));
  assert.ok(status.indexOf("paymentsConfigured(env)")<status.indexOf("paymentSchemaGate(env)"));
  assert.ok(status.includes("payments_enabled:false"));
  const webhook=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("\nasync function openPaymentDispute"));
  assert.ok(webhook.indexOf("paymentsConfigured(env)")<webhook.indexOf("readBoundedWebhookBody(request)"));
  assert.ok(webhook.indexOf("paymentsConfigured(env)")<webhook.indexOf("assertPaymentWebhookSchema(env)"));
});
test("manual settlement handlers stay fail-closed without PSP adapter",()=>{
  for(const name of ["finalizeMissionPayment","paymentAdminResolve"]){
    const start=source.indexOf("async function "+name);
    const end=source.indexOf("\nasync function ",start+10);
    const body=source.slice(start,end);
    assert.match(body,/ok:false/);
    assert.match(body,/PSP_.*REQUIRED/);
    assert.doesNotMatch(body,/ensurePaymentSchema\(env\)/);
  }
});

test("payment schema readiness is read-only and the readiness job does not create payment tables",()=>{
  const helper=source.slice(source.indexOf("export async function assertPaymentSchemaReady"),source.indexOf("async function paymentSchemaGate"));
  assert.doesNotMatch(helper,/CREATE TABLE|CREATE INDEX|INSERT INTO|UPDATE |DELETE FROM/);
  assert.match(helper,/sqlite_master/);
  assert.match(helper,/PRAGMA table_info/);
  assert.match(helper,/claim_token/);
  const check=source.slice(source.indexOf("async function productionConfigCheck"),source.indexOf("async function finalProductionAudit"));
  assert.doesNotMatch(check,/ensure[A-Za-z]+Schema\(env\)/);
  assert.match(check,/payment_webhook_claims/);
  assert.match(check,/payment_webhook_settlements/);
});
