import { readFileSync } from "node:fs";
import test from "node:test";import assert from "node:assert/strict";
import {creatorDataRightsOutboxLeaseSnapshotPreflight as preflight} from "../src/belybuz/orbit/creator-data-rights-outbox-lease-snapshot-preflight.js";
const base=()=>({scope:{tenantId:"t-1",eventId:"e-1",consumer:"c-1",purpose:"creator_data_rights_outbox_lease_snapshot_preflight"},leaseSnapshot:{tenantId:"t-1",eventId:"e-1",consumer:"c-1",leaseId:"l-1",ownerId:"worker-1",outboxFingerprint:"a".repeat(64),status:"active",acquiredAtMs:100,heartbeatAtMs:120,expiresAtMs:200,revokedAtMs:null},nowMs:150});
test("valid lease snapshot yields candidate only, never authorization",()=>{const r=preflight(base());assert.equal(r.outcome,"lease_snapshot_candidate");assert.equal(r.leaseCandidate,true);assert.equal(r.leaseSnapshotVerified,false);assert.equal(r.deliveryAllowed,false);assert.equal(r.executionAllowed,false);});
test("tenant event consumer scope is exact",()=>{for(const mutate of [x=>x.leaseSnapshot.tenantId="t-2",x=>x.leaseSnapshot.eventId="e-2",x=>x.scope.consumer="c-2"]){const x=base();mutate(x);assert.equal(preflight(x).code,"SCOPE_BINDING_INVALID");}});
test("inactive, revoked and expired leases fail closed",()=>{let x=base();x.leaseSnapshot.status="released";assert.equal(preflight(x).code,"LEASE_STATUS_INVALID");x=base();x.leaseSnapshot.revokedAtMs=130;assert.equal(preflight(x).code,"LEASE_REVOKED");x=base();x.nowMs=200;assert.equal(preflight(x).code,"LEASE_EXPIRED");});
test("invalid chronology fails",()=>{const x=base();x.leaseSnapshot.heartbeatAtMs=99;assert.equal(preflight(x).code,"LEASE_TIME_INVALID");});
test("future heartbeat and expiry before acquisition fail",()=>{let x=base();x.leaseSnapshot.heartbeatAtMs=151;assert.equal(preflight(x).code,"LEASE_TIME_INVALID");x=base();x.leaseSnapshot.expiresAtMs=90;assert.equal(preflight(x).code,"LEASE_TIME_INVALID");});
test("strict schemas and fingerprint required",()=>{let x=base();x.leaseSnapshot.extra=true;assert.equal(preflight(x).code,"SHAPE_INVALID");x=base();x.leaseSnapshot.outboxFingerprint="bad";assert.equal(preflight(x).code,"VALUE_INVALID");});
test("purpose and binding fail closed",()=>{let x=base();x.scope.purpose="wrong";assert.equal(preflight(x).code,"PURPOSE_INVALID");});
test("hostile proxies and accessor objects are rejected",()=>{const x=new Proxy(base(),{ownKeys(){throw Error("trap")}});assert.deepEqual(preflight(x),{outcome:"blocked",code:"INPUT_SHAPE",leaseVerified:false,deliveryAllowed:false,executionAllowed:false});const y=base();Object.defineProperty(y.leaseSnapshot,"ownerId",{enumerable:true,get(){throw Error("trap")}});assert.equal(preflight(y).code,"SHAPE_INVALID");});
test("does not claim authentication, uniqueness, heartbeat freshness or side effects",()=>{const r=preflight(base());for(const k of ["leaseSourceAuthenticated","leaseUniquenessVerified","heartbeatFreshnessVerified","deliveryAllowed","executionAllowed","mutationPerformed","externalSideEffectPerformed"])assert.equal(r[k],false,k);});
test("bad time types and negative values block",()=>{let x=base();x.nowMs=-1;assert.equal(preflight(x).code,"VALUE_INVALID");x=base();x.leaseSnapshot.expiresAtMs=1.5;assert.equal(preflight(x).code,"VALUE_INVALID");});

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
