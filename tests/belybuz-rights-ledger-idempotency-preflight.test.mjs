import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { creatorDataRightsLedgerIdempotencyPreflight as preflight } from "../src/belybuz/orbit/creator-data-rights-ledger-idempotency-preflight.js";
const base=()=>({scope:{tenantId:"tenant-1",requestId:"request-1",purpose:"creator_data_rights_ledger_idempotency_preflight"},operation:"append_approval",key:"idem-1",fingerprint:"a".repeat(64),existingRecord:null,nowMs:5000});
const record=()=>({recordId:"record-1",tenantId:"tenant-1",requestId:"request-1",operation:"append_approval",key:"idem-1",fingerprint:"a".repeat(64),resultEventId:"event-5",resultVersion:5,createdAtMs:1000,expiresAtMs:9000});
test("no record returns candidate only; never authorizes a write",()=>{const r=preflight(base());assert.equal(r.outcome,"idempotency_record_absent_candidate");assert.equal(r.recordFound,false);assert.equal(r.appendAllowed,false);assert.equal(r.mutationPerformed,false);assert.equal(r.executionAllowed,false);});
test("matching fingerprint returns replay candidate without executing replay",()=>{const x=base();x.existingRecord=record();const r=preflight(x);assert.equal(r.outcome,"idempotency_replay_candidate");assert.equal(r.resultEventId,"event-5");assert.equal(r.resultVersion,5);assert.equal(r.replayPerformed,false);assert.equal(r.mutationPerformed,false);assert.equal(r.eventAppended,false);assert.equal(r.executionAllowed,false);});
test("same key with different fingerprint is a conflict candidate, fail closed",()=>{const x=base();x.existingRecord=record();x.fingerprint="b".repeat(64);const r=preflight(x);assert.equal(r.code,"IDEMPOTENCY_FINGERPRINT_MISMATCH");assert.equal(r.conflictCandidate,true);assert.equal(r.mutationPerformed,false);assert.equal(r.executionAllowed,false);});
test("tenant, request, operation and key binding are exact",()=>{for(const mutate of [x=>x.existingRecord.tenantId="tenant-other",x=>x.existingRecord.requestId="request-other",x=>x.existingRecord.operation="close_decision",x=>x.existingRecord.key="idem-other"]){const x=base();x.existingRecord=record();mutate(x);assert.equal(preflight(x).code,"RECORD_SCOPE_MISMATCH");}});
test("expired, future or invalid record windows fail closed",()=>{const x=base();x.existingRecord=record();x.existingRecord.expiresAtMs=x.nowMs;assert.equal(preflight(x).code,"RECORD_EXPIRED_OR_TIME_INVALID");const y=base();y.existingRecord=record();y.existingRecord.createdAtMs=y.nowMs+1;assert.equal(preflight(y).code,"RECORD_EXPIRED_OR_TIME_INVALID");const z=base();z.existingRecord=record();z.existingRecord.expiresAtMs=z.existingRecord.createdAtMs;assert.equal(preflight(z).code,"RECORD_EXPIRED_OR_TIME_INVALID");});
test("allowlisted operation, strict shape and fingerprints required",()=>{const x=base();x.operation="arbitrary";assert.equal(preflight(x).code,"REQUEST_SCOPE_OR_INPUT_INVALID");const y=base();y.existingRecord=record();y.existingRecord.raw="extra";assert.equal(preflight(y).code,"RECORD_SHAPE_INVALID");const z=base();z.fingerprint="bad";assert.equal(preflight(z).code,"REQUEST_SCOPE_OR_INPUT_INVALID");});
test("record identifiers, result versions and timestamps reject malformed values",()=>{const x=base();x.existingRecord=record();x.existingRecord.resultVersion=-1;assert.equal(preflight(x).code,"RECORD_VALUE_INVALID");const y=base();y.existingRecord=record();y.existingRecord.fingerprint="bad";assert.equal(preflight(y).code,"RECORD_VALUE_INVALID");const z=base();z.existingRecord=record();z.existingRecord.resultEventId="";assert.equal(preflight(z).code,"RECORD_VALUE_INVALID");});
test("purpose and scope must be exact; malformed input fails closed",()=>{const x=base();x.scope.purpose="wrong";assert.equal(preflight(x).code,"REQUEST_SCOPE_OR_INPUT_INVALID");const y=new Proxy(base(),{ownKeys(){throw Error("trap")}});assert.deepEqual(preflight(y),{outcome:"blocked",code:"INPUT_SHAPE"});const z=base();Object.defineProperty(z.scope,"requestId",{enumerable:true,get(){throw Error("trap")}});assert.equal(preflight(z).code,"REQUEST_SCOPE_OR_INPUT_INVALID");});
test("record lookup absence is explicitly not verified from storage",()=>{const x=base();const r=preflight(x);assert.equal(r.recordLookupPerformed,false);assert.equal(r.storageVerified,false);assert.equal(r.authorizationVerified,false);assert.equal(r.outboxWritten,false);assert.equal(r.sideEffectPerformed,false);});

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
