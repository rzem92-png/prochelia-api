import test from "node:test";import assert from "node:assert/strict";import {readFile} from "node:fs/promises";
import {creatorDataRightsOutboxManualRetryAtomicTransactionPlanPreflight as preflight} from "../src/belybuz/orbit/creator-data-rights-outbox-manual-retry-atomic-transaction-plan-preflight.js";
const b=()=>{const p={transactionId:"tx1",requestFingerprint:"a".repeat(64),idempotencyFingerprint:"b".repeat(64),plannedAtMs:100,deadlineMs:1000,operations:[]};["compare_and_swap_claim","insert_retry_request_unique","append_audit_record"].forEach((operation,i)=>p.operations.push({operation,transactionId:p.transactionId,tenantId:"t1",eventId:"e1",consumer:"c1",requestFingerprint:p.requestFingerprint,idempotencyFingerprint:p.idempotencyFingerprint,order:i+1}));return {scope:{tenantId:"t1",eventId:"e1",consumer:"c1",purpose:"creator_data_rights_outbox_manual_retry_atomic_transaction_plan_preflight"},plan:p,nowMs:200}};
test("validates ordered atomic plan candidate only",()=>{const r=preflight(b());assert.equal(r.outcome,"retry_atomic_transaction_candidate");assert.equal(r.storageAtomicityVerified,false);assert.equal(r.transactionExecuted,false);assert.equal(r.executionAllowed,false);});
test("rejects operation order, transaction and scope mismatches",()=>{let x=b();x.plan.operations[1].order=3;assert.equal(preflight(x).code,"OPERATION_PLAN_INVALID");x=b();x.plan.operations[2].transactionId="other";assert.equal(preflight(x).code,"OPERATION_PLAN_INVALID");x=b();x.plan.operations[0].tenantId="t2";assert.equal(preflight(x).code,"OPERATION_PLAN_INVALID");});
test("strict schema, purpose and deadline",()=>{let x=b();x.plan.extra=1;assert.equal(preflight(x).code,"SHAPE_INVALID");x=b();x.scope.purpose="wrong";assert.equal(preflight(x).code,"PURPOSE_INVALID");x=b();x.plan.deadlineMs=400000;assert.equal(preflight(x).code,"PLAN_TIME_INVALID");x=b();x.plan.plannedAtMs=300;x.plan.deadlineMs=250;assert.equal(preflight(x).code,"PLAN_TIME_INVALID");x=b();x.plan.deadlineMs=x.plan.plannedAtMs;assert.equal(preflight(x).code,"PLAN_TIME_INVALID");assert.equal(preflight(null).code,"INPUT_SHAPE");});

test("rejects sparse, accessor, extra-key and nonstandard operation arrays",()=>{let x=b();delete x.plan.operations[1];assert.equal(preflight(x).code,"VALUE_INVALID");x=b();let invoked=0;Object.defineProperty(x.plan.operations,"0",{get(){invoked++;return {}},enumerable:true,configurable:true});assert.equal(preflight(x).code,"VALUE_INVALID");assert.equal(invoked,0);x=b();x.plan.operations.extra=true;assert.equal(preflight(x).code,"VALUE_INVALID");x=b();Object.setPrototypeOf(x.plan.operations,{0:{},1:{},2:{},length:3});assert.equal(preflight(x).code,"VALUE_INVALID");});


test("root, plan, array and operation Proxy get traps are not invoked",()=>{let x=b(),called=false;const root=new Proxy(x,{get(){called=true;throw Error("root get trap")}});assert.equal(preflight(root).outcome,"retry_atomic_transaction_candidate");assert.equal(called,false);x=b();called=false;x.plan=new Proxy(x.plan,{get(){called=true;throw Error("plan get trap")}});assert.equal(preflight(x).outcome,"retry_atomic_transaction_candidate");assert.equal(called,false);x=b();called=false;x.plan.operations=new Proxy(x.plan.operations,{get(){called=true;throw Error("array get trap")}});assert.equal(preflight(x).outcome,"retry_atomic_transaction_candidate");assert.equal(called,false);x=b();called=false;x.plan.operations[0]=new Proxy(x.plan.operations[0],{get(){called=true;throw Error("operation get trap")}});assert.equal(preflight(x).outcome,"retry_atomic_transaction_candidate");assert.equal(called,false);});
test("accessor fields and hostile ownKeys fail closed without getter invocation",()=>{let x=b(),called=false;Object.defineProperty(x.plan,"transactionId",{get(){called=true;return "tx1"},enumerable:true});assert.equal(preflight(x).code,"SHAPE_INVALID");assert.equal(called,false);const hostile=new Proxy({}, {ownKeys(){throw Error("ownKeys trap")}});assert.equal(preflight(hostile).code,"INPUT_SHAPE");});

test("all BELYBUZ, V7 and Worker validation workflows check out the PR head read-only",async()=>{
 const workflows=[
  "../.github/workflows/belybuz-clean-trust-evidence-key-rotation.yml",
  "../.github/workflows/v7-security-tests.yml",
  "../.github/workflows/worker-build-validation.yml"
 ];
 for(const file of workflows){
  const source=await readFile(new URL(file,import.meta.url),"utf8");
  assert.match(source,/uses:\s*actions\/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09/);
  assert.match(source,/ref:\s*\$\{\{\s*github\.event\.pull_request\.head\.sha(?:\s*\|\|\s*github\.sha)?\s*\}\}/);
  assert.match(source,/persist-credentials:\s*false/);
  assert.match(source,/permissions:\s*\n\s+contents:\s+read/);
 }
});
