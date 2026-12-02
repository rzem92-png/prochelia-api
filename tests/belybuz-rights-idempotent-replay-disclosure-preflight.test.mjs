import { readFileSync } from "node:fs";
import test from "node:test";import assert from "node:assert/strict";
import {creatorDataRightsIdempotentReplayDisclosurePreflight as preflight} from "../src/belybuz/orbit/creator-data-rights-idempotent-replay-disclosure-preflight.js";
const base=()=>({scope:{tenantId:"t-1",requestId:"r-1",decisionId:"d-1",purpose:"creator_data_rights_idempotent_replay_disclosure_preflight"},identitySnapshot:{tenantId:"t-1",requestId:"r-1",decisionId:"d-1",actorId:"a-1",authenticationStatus:"authenticated",authorizationVersion:"auth-v3",issuedAtMs:1000,expiresAtMs:8000,revocationCheckedAtMs:1100},maxAuthenticationAgeMs:60000,maxRevocationAgeMs:30000,replayRecord:{tenantId:"t-1",requestId:"r-1",decisionId:"d-1",operation:"append_approval",key:"idem-1",fingerprint:"a".repeat(64),resultEventId:"ev-1",resultVersion:3,createdAtMs:1200,expiresAtMs:7000},nowMs:1500});
test("valid replay disclosure envelope is not authorization or disclosure",()=>{const r=preflight(base());assert.equal(r.outcome,"replay_disclosure_preflight_valid");assert.equal(r.disclosureAllowed,false);assert.equal(r.authorizationVerified,false);assert.equal(r.identitySnapshotAuthenticityVerified,false);assert.equal(r.replayPerformed,false);assert.equal(r.executionAllowed,false);});
test("tenant, request and decision bind exactly across scope, identity and record",()=>{for(const mutate of [x=>x.identitySnapshot.tenantId="t-2",x=>x.replayRecord.requestId="r-2",x=>x.scope.decisionId="d-2",x=>x.identitySnapshot.decisionId="d-2"]){const x=base();mutate(x);assert.equal(preflight(x).code,"SCOPE_BINDING_INVALID");}});
test("authentication status and identity freshness fail closed",()=>{const x=base();x.identitySnapshot.authenticationStatus="anonymous";assert.equal(preflight(x).code,"IDENTITY_SNAPSHOT_STALE_OR_INVALID");const y=base();y.identitySnapshot.expiresAtMs=y.nowMs;assert.equal(preflight(y).code,"IDENTITY_SNAPSHOT_STALE_OR_INVALID");const z=base();z.identitySnapshot.revocationCheckedAtMs=z.nowMs+1;assert.equal(preflight(z).code,"IDENTITY_SNAPSHOT_STALE_OR_INVALID");});
test("identity and revocation observations older than their explicit freshness windows fail closed",()=>{const x=base();x.nowMs=100000;x.identitySnapshot.issuedAtMs=x.nowMs-x.maxAuthenticationAgeMs-1;x.identitySnapshot.revocationCheckedAtMs=x.identitySnapshot.issuedAtMs;x.identitySnapshot.expiresAtMs=x.nowMs+50000;assert.equal(preflight(x).code,"IDENTITY_SNAPSHOT_STALE_OR_INVALID");const y=base();y.nowMs=100000;y.identitySnapshot.issuedAtMs=y.nowMs-20000;y.identitySnapshot.revocationCheckedAtMs=y.nowMs-y.maxRevocationAgeMs-1;y.identitySnapshot.expiresAtMs=y.nowMs+50000;assert.equal(preflight(y).code,"IDENTITY_SNAPSHOT_STALE_OR_INVALID");});
test("freshness thresholds must be positive and capped at five minutes",()=>{const x=base();x.maxRevocationAgeMs=300001;assert.equal(preflight(x).code,"VALUE_INVALID");const y=base();y.maxAuthenticationAgeMs=0;assert.equal(preflight(y).code,"VALUE_INVALID");});
test("future issued time and revocation check before issuance are rejected",()=>{const x=base();x.identitySnapshot.issuedAtMs=x.nowMs+1;assert.equal(preflight(x).code,"IDENTITY_SNAPSHOT_STALE_OR_INVALID");const y=base();y.identitySnapshot.revocationCheckedAtMs=y.identitySnapshot.issuedAtMs-1;assert.equal(preflight(y).code,"IDENTITY_SNAPSHOT_STALE_OR_INVALID");});
test("record expiry and future creation fail closed",()=>{const x=base();x.replayRecord.expiresAtMs=x.nowMs;assert.equal(preflight(x).code,"REPLAY_RECORD_TIME_INVALID");const y=base();y.replayRecord.createdAtMs=y.nowMs+1;assert.equal(preflight(y).code,"REPLAY_RECORD_TIME_INVALID");});
test("operation allowlist and strict shape enforced",()=>{const x=base();x.replayRecord.operation="custom";assert.equal(preflight(x).code,"PURPOSE_OR_OPERATION_INVALID");const y=base();y.replayRecord.rawPayload="x";assert.equal(preflight(y).code,"SHAPE_INVALID");});
test("invalid identity, record and result values blocked",()=>{const x=base();x.identitySnapshot.actorId="";assert.equal(preflight(x).code,"VALUE_INVALID");const y=base();y.replayRecord.fingerprint="bad";assert.equal(preflight(y).code,"VALUE_INVALID");const z=base();z.replayRecord.resultVersion=-1;assert.equal(preflight(z).code,"VALUE_INVALID");});
test("scope purpose mismatch and unsafe input fail closed",()=>{const x=base();x.scope.purpose="wrong";assert.equal(preflight(x).code,"PURPOSE_OR_OPERATION_INVALID");const y=new Proxy(base(),{ownKeys(){throw Error("trap")}});assert.deepEqual(preflight(y),{outcome:"blocked",code:"INPUT_SHAPE"});});
test("accessor and hostile nested object rejected",()=>{const x=base();Object.defineProperty(x.identitySnapshot,"actorId",{enumerable:true,get(){throw Error("trap")}});assert.equal(preflight(x).code,"SHAPE_INVALID");const y=base();y.replayRecord=Object.create({tenantId:"t-1"});assert.equal(preflight(y).code,"SHAPE_INVALID");});
test("no record lookup, replay, disclosure or effects performed",()=>{const r=preflight(base());for(const k of ["recordLookupPerformed","replayPerformed","disclosureAllowed","mutationPerformed","eventAppended","outboxWritten","sideEffectPerformed","executionAllowed"])assert.equal(r[k],false,k);});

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
