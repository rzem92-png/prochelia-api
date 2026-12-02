import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { creatorDataRightsLedgerAtomicAppendPlanPreflight as preflight } from "../src/belybuz/orbit/creator-data-rights-ledger-atomic-append-plan-preflight.js";
const operations=["compare_and_swap_decision_version","append_decision_event","update_proposal_state_version","insert_idempotency_record","insert_outbox_intent"];
const step=(operation,p)=>({operation,transactionId:p.transactionId,tenantId:p.tenantId,decisionId:p.decisionId,requestId:p.requestId,expectedVersion:p.expectedVersion,nextVersion:p.nextVersion,expectedSequence:p.expectedSequence,nextSequence:p.nextSequence,idempotencyKey:p.idempotencyKey,requestFingerprint:p.requestFingerprint,outboxConsumer:p.outboxConsumer,outboxPayloadFingerprint:p.outboxPayloadFingerprint});
const base=()=>{const p={transactionId:"txn-1",tenantId:"tenant-1",decisionId:"decision-1",requestId:"request-1",expectedVersion:4,nextVersion:5,expectedSequence:7,nextSequence:8,previousEventHash:"a".repeat(64),eventHash:"b".repeat(64),eventId:"event-8",idempotencyKey:"idem-8",requestFingerprint:"c".repeat(64),outboxConsumer:"rights-fulfilment",outboxPayloadFingerprint:"d".repeat(64),createdAtMs:1200};p.steps=operations.map(op=>step(op,p));return {current:{tenantId:p.tenantId,decisionId:p.decisionId,requestId:p.requestId,version:4,sequence:7,eventHash:p.previousEventHash,updatedAtMs:1000},plan:p,scope:{tenantId:p.tenantId,decisionId:p.decisionId,requestId:p.requestId,purpose:"creator_data_rights_ledger_atomic_append_plan_preflight"},nowMs:1500};};
test("complete atomic plan is a candidate only and never executes",()=>{const r=preflight(base());assert.equal(r.outcome,"atomic_append_plan_candidate");assert.equal(r.preflightValid,true);for(const k of ["transactionalAtomicityVerified","storageConstraintVerified","authorityVerified","liveRevocationChecked","legalHoldChecked","casPerformed","eventAppended","proposalUpdated","idempotencyStored","outboxWritten","transactionExecuted","sideEffectPerformed","executionAllowed"])assert.equal(r[k],false,k);});
test("required operation order is exact and no duplicate or omitted step passes",()=>{const x=base();x.plan.steps.reverse();assert.equal(preflight(x).code,"OPERATION_ORDER_INVALID");const y=base();y.plan.steps.pop();assert.equal(preflight(y).code,"STEP_ARRAY_INVALID");});
test("transaction, tenant and request bindings must match across every step",()=>{for(const mutate of [x=>x.plan.steps[0].transactionId="txn-other",x=>x.plan.steps[1].tenantId="tenant-other",x=>x.plan.steps[2].requestId="request-other",x=>x.plan.steps[3].idempotencyKey="idem-other",x=>x.plan.steps[4].requestFingerprint="e".repeat(64)]){const x=base();mutate(x);assert.equal(preflight(x).code,"STEP_BINDING_INVALID");}});
test("current scope and purpose are exact",()=>{for(const mutate of [x=>x.scope.tenantId="tenant-other",x=>x.plan.decisionId="decision-other",x=>x.scope.purpose="wrong"]){const x=base();mutate(x);assert.equal(preflight(x).code,"SCOPE_BINDING_INVALID");}});
test("expected and next versions must represent one CAS step",()=>{const x=base();x.plan.expectedVersion=3;assert.equal(preflight(x).code,"VERSION_OR_SEQUENCE_PLAN_INVALID");const y=base();y.plan.nextVersion=6;assert.equal(preflight(y).code,"VERSION_OR_SEQUENCE_PLAN_INVALID");});
test("sequence increments exactly once and chain predecessor matches",()=>{const x=base();x.plan.nextSequence=9;assert.equal(preflight(x).code,"VERSION_OR_SEQUENCE_PLAN_INVALID");const y=base();y.plan.previousEventHash="e".repeat(64);assert.equal(preflight(y).code,"CHAIN_LINK_INVALID");});
test("event hash must differ from current and predecessor hash",()=>{const x=base();x.plan.eventHash=x.current.eventHash;assert.equal(preflight(x).code,"CHAIN_LINK_INVALID");const y=base();y.plan.eventHash=y.plan.previousEventHash;assert.equal(preflight(y).code,"CHAIN_LINK_INVALID");});
test("time window is monotonic, safe and not future",()=>{const x=base();x.plan.createdAtMs=999;assert.equal(preflight(x).code,"CHRONOLOGY_INVALID");const y=base();y.plan.createdAtMs=1501;assert.equal(preflight(y).code,"CHRONOLOGY_INVALID");const z=base();z.nowMs=Number.MAX_SAFE_INTEGER+1;assert.equal(preflight(z).code,"IDENTIFIER_HASH_OR_TIME_INVALID");});
test("malformed hashes, identifiers, unknown fields and accessors reject",()=>{const x=base();x.plan.requestFingerprint="bad";assert.equal(preflight(x).code,"IDENTIFIER_HASH_OR_TIME_INVALID");const y=base();y.plan.extra=true;assert.equal(preflight(y).code,"SHAPE_INVALID");const z=base();Object.defineProperty(z.plan,"eventHash",{enumerable:true,get(){throw Error("trap")}});assert.equal(preflight(z).code,"SHAPE_INVALID");});
test("hostile proxies and sparse arrays fail closed",()=>{const x=new Proxy(base(),{ownKeys(){throw Error("trap")}});assert.deepEqual(preflight(x),{outcome:"blocked",code:"INPUT_SHAPE"});const y=base();y.plan.steps[2]=undefined;assert.equal(preflight(y).code,"STEP_ARRAY_INVALID");const z=base();z.plan.steps.extra=1;assert.equal(preflight(z).code,"STEP_ARRAY_INVALID");});
test("outbox consumer and payload fingerprint bind across the entire atomic plan",()=>{const x=base();x.plan.steps[4].outboxConsumer="other-consumer";assert.equal(preflight(x).code,"STEP_BINDING_INVALID");const y=base();y.plan.steps[4].outboxPayloadFingerprint="e".repeat(64);assert.equal(preflight(y).code,"STEP_BINDING_INVALID");});
test("each step must have an exact schema",()=>{const x=base();x.plan.steps[0].raw=true;assert.equal(preflight(x).code,"STEP_SHAPE_INVALID");});
test("no missing transactional steps can be hidden behind another operation",()=>{const x=base();x.plan.steps[3].operation="append_decision_event";assert.equal(preflight(x).code,"OPERATION_ORDER_INVALID");});

test("BELYBUZ, V7 and Worker workflows validate the exact PR head with immutable actions",()=>{
  const files=[
    "../.github/workflows/belybuz-rights-recommendation-tests.yml",
    "../.github/workflows/v7-security-tests.yml",
    "../.github/workflows/worker-build-validation.yml"
  ];
  for(const path of files){
    const source=readFileSync(new URL(path,import.meta.url),"utf8");
    assert.ok(source.includes("actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09"));
    assert.ok(source.includes("ref: ${{ github.event.pull_request.head.sha || github.sha }}"));
    assert.ok(source.includes("persist-credentials: false"));
    assert.ok(source.includes("actions/setup-node@a0853c24544627f65ddf259abe73b1d18a591444"));
  }
});
