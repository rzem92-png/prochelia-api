import test from "node:test";
import assert from "node:assert/strict";
import { creatorDataRightsOutboxRevocationSnapshotCanonicalFingerprintPreflight as preflight } from "../src/belybuz/orbit/creator-data-rights-outbox-revocation-snapshot-canonical-fingerprint-preflight.js";

const wc = globalThis.crypto ?? (await import("node:crypto")).webcrypto;
const canonical = r => JSON.stringify({
  issuer:r.issuer,keyId:r.keyId,tenantId:r.tenantId,eventId:r.eventId,consumer:r.consumer,
  keyFingerprint:r.keyFingerprint,status:r.status,checkedAtMs:r.checkedAtMs,
  expiresAtMs:r.expiresAtMs,policyVersion:r.policyVersion
});
const hash = async s => [...new Uint8Array(await wc.subtle.digest("SHA-256",new TextEncoder().encode(s)))]
  .map(v=>v.toString(16).padStart(2,"0")).join("");
const build = async () => {
  const snapshot = {
    issuer:"i-1",keyId:"k-1",tenantId:"t-1",eventId:"e-1",consumer:"c-1",
    keyFingerprint:"a".repeat(64),status:"not_revoked",checkedAtMs:100,
    expiresAtMs:200,policyVersion:"p1",revocationFingerprint:"0".repeat(64)
  };
  snapshot.revocationFingerprint=await hash(canonical(snapshot));
  return {
    scope:{tenantId:"t-1",eventId:"e-1",consumer:"c-1",purpose:"creator_data_rights_outbox_revocation_snapshot_canonical_fingerprint_preflight"},
    snapshot,expectedFingerprint:snapshot.revocationFingerprint,nowMs:150
  };
};

test("canonical not-revoked snapshot is only a digest candidate, never authority",async()=>{
  const r=await preflight(await build());
  assert.equal(r.outcome,"revocation_snapshot_fingerprint_candidate");
  assert.equal(r.revocationFingerprintConsistent,true);
  assert.equal(r.revocationVerified,false);
  assert.equal(r.authorityVerified,false);
  assert.equal(r.mutationPerformed,false);
  assert.equal(r.retryPermitted,false);
  assert.equal(r.dispatchAttempted,false);
  assert.equal(r.executionAllowed,false);
});

test("canonical field tampering and scope substitution fail closed",async()=>{
  let x=await build(); x.snapshot.policyVersion="p2";
  assert.equal((await preflight(x)).code,"FINGERPRINT_MISMATCH");
  x=await build(); x.scope.tenantId="t-2";
  assert.equal((await preflight(x)).code,"SCOPE_BINDING_INVALID");
  x=await build(); x.snapshot.eventId="e-2";
  assert.equal((await preflight(x)).code,"SCOPE_BINDING_INVALID");
});

test("expected digest mismatch, revoked and unknown status never become positive candidates",async()=>{
  let x=await build(); x.expectedFingerprint="b".repeat(64);
  assert.equal((await preflight(x)).code,"EXPECTED_FINGERPRINT_BINDING_INVALID");
  x=await build(); x.snapshot.status="revoked";
  x.snapshot.revocationFingerprint=await hash(canonical(x.snapshot)); x.expectedFingerprint=x.snapshot.revocationFingerprint;
  assert.equal((await preflight(x)).code,"KEY_REVOKED");
  x=await build(); x.snapshot.status="unknown";
  x.snapshot.revocationFingerprint=await hash(canonical(x.snapshot)); x.expectedFingerprint=x.snapshot.revocationFingerprint;
  assert.equal((await preflight(x)).code,"REVOCATION_UNKNOWN");
});

test("stale, future, reversed and excessive snapshot windows fail closed",async()=>{
  for (const mutate of [
    r=>{r.checkedAtMs=151;},
    r=>{r.expiresAtMs=149;},
    r=>{r.expiresAtMs=r.checkedAtMs;},
    r=>{r.expiresAtMs=120101;}
  ]) {
    const x=await build(); mutate(x.snapshot);
    x.snapshot.revocationFingerprint=await hash(canonical(x.snapshot));
    x.expectedFingerprint=x.snapshot.revocationFingerprint;
    assert.equal((await preflight(x)).code,"FRESHNESS_INVALID");
  }
});

test("strict schemas, accessors, symbols, malformed hashes and unsafe proxies fail closed",async()=>{
  let x=await build(); x.snapshot.extra=true;
  assert.equal((await preflight(x)).code,"SHAPE_INVALID");
  x=await build(); x.snapshot.revocationFingerprint="bad";
  assert.equal((await preflight(x)).code,"VALUE_INVALID");
  x=await build(); Object.defineProperty(x.snapshot,"issuer",{enumerable:true,get(){throw new Error("getter executed");}});
  assert.equal((await preflight(x)).code,"SHAPE_INVALID");
  x=await build(); x.snapshot[Symbol("hidden")]="x";
  assert.equal((await preflight(x)).code,"SHAPE_INVALID");
  const hostile=new Proxy({}, { ownKeys(){throw new Error("hostile");} });
  assert.equal((await preflight(hostile)).code,"INPUT_SHAPE");
  assert.equal((await preflight(null)).code,"INPUT_SHAPE");
});

test("null-prototype plain records are accepted without granting authority",async()=>{
  const x=await build();
  const scope=Object.assign(Object.create(null),x.scope);
  const snapshot=Object.assign(Object.create(null),x.snapshot);
  const r=await preflight({...x,scope,snapshot});
  assert.equal(r.outcome,"revocation_snapshot_fingerprint_candidate");
  assert.equal(r.authorityVerified,false);
  assert.equal(r.executionAllowed,false);
});
