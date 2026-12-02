import test from "node:test";
import assert from "node:assert/strict";
import { creatorDataRightsOutboxSourceAttestationPreflight as preflight } from "../src/belybuz/orbit/creator-data-rights-outbox-source-attestation-preflight.js";

const base=()=>({
  scope:{tenantId:"t1",eventId:"e1",consumer:"c1",purpose:"creator_data_rights_outbox_source_attestation_preflight"},
  attestation:{schemaVersion:1,issuer:"issuer1",keyId:"key1",algorithm:"Ed25519",tenantId:"t1",eventId:"e1",consumer:"c1",resourceType:"rights_request",resourceId:"r1",action:"review_requested",issuedAtMs:900,expiresAtMs:2000,signature:"A".repeat(86)},
  nowMs:1000
});

test("accepts bounded metadata candidate but never asserts crypto/trust or returns signature bytes",()=>{
  const r=preflight(base());
  assert.equal(r.outcome,"attestation_candidate");
  assert.equal(r.signatureShapeValid,true);
  assert.equal(r.signatureVerified,false);
  assert.equal(r.keyTrustVerified,false);
  assert.equal(r.sourceAuthorized,false);
  assert.equal(r.executionAllowed,false);
  assert.equal(Object.hasOwn(r,"attestation"),false);
  assert.equal(JSON.stringify(r).includes("A".repeat(86)),false);
});

test("rejects unknown metadata fields and malformed signature shape",()=>{
  const x=base();x.attestation.freeText="secret";
  assert.equal(preflight(x).code,"SHAPE_INVALID");
  const y=base();y.attestation.signature="!";
  assert.equal(preflight(y).code,"VALUE_INVALID");
});

test("requires canonical unpadded base64url for a 64-byte Ed25519 signature",()=>{
  for(const signature of ["A".repeat(85),"A".repeat(85)+"B","A".repeat(84)+"==","A".repeat(85)+"!"]){
    const x=base();x.attestation.signature=signature;
    assert.equal(preflight(x).code,"VALUE_INVALID");
  }
});

test("strictly binds tenant, event and consumer",()=>{
  for(const k of ["tenantId","eventId","consumer"]){
    const x=base();x.attestation[k]="different";
    assert.equal(preflight(x).code,"SCOPE_BINDING_INVALID");
  }
});

test("rejects expired, future-issued and excessive TTL",()=>{
  let x=base();x.attestation.expiresAtMs=999;
  assert.equal(preflight(x).code,"ATTESTATION_EXPIRED");
  x=base();x.attestation.issuedAtMs=31001;
  assert.equal(preflight(x).code,"ISSUED_IN_FUTURE");
  x=base();x.attestation.expiresAtMs=301000;
  assert.equal(preflight(x).code,"TTL_INVALID");
});

test("requires allowlisted algorithm, purpose and plain inputs",()=>{
  let x=base();x.attestation.algorithm="RS256";
  assert.equal(preflight(x).code,"VALUE_INVALID");
  x=base();x.scope.purpose="wrong";
  assert.equal(preflight(x).code,"PURPOSE_INVALID");
  assert.equal(preflight(null).code,"INPUT_SHAPE");
  const hostile=new Proxy(base(),{ownKeys(){throw Error("trap")}});
  assert.equal(preflight(hostile).code,"INPUT_SHAPE");
});
