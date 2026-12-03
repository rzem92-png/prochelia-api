import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {creatorDataRightsOutboxTrustAnchorPinProvenancePreflight as preflight} from "../src/belybuz/orbit/creator-data-rights-outbox-trust-anchor-pin-provenance-preflight.js";
const sha=x=>createHash("sha256").update(x).digest("hex");
const canonical=p=>JSON.stringify({policyId:p.policyId,policyVersion:p.policyVersion,tenantId:p.tenantId,eventId:p.eventId,consumer:p.consumer,issuer:p.issuer,anchorId:p.anchorId,anchorKeyId:p.anchorKeyId,anchorFingerprint:p.anchorFingerprint,source:p.source,status:p.status,approvedAtMs:p.approvedAtMs,expiresAtMs:p.expiresAtMs,observedAtMs:p.observedAtMs,snapshotExpiresAtMs:p.snapshotExpiresAtMs});
const refresh=x=>{x.pinSnapshot.policyFingerprint=sha(canonical(x.pinSnapshot));x.expectedPinFingerprint=x.pinSnapshot.policyFingerprint;return x;};
const b=()=>{const key=Uint8Array.from({length:32},(_,i)=>i+1),pub=Buffer.from(key).toString("base64url"),fingerprint=sha(key);const anchor={anchorId:"anchor-1",issuer:"issuer-1",keyId:"root-1",tenantId:"t-1",eventId:"e-1",consumer:"c-1",algorithm:"Ed25519",publicKeyBase64Url:pub,fingerprint,status:"active",purpose:"creator_data_rights_outbox_key_snapshot_signer",issuedAtMs:1000,expiresAtMs:90000,observedAtMs:1500,snapshotExpiresAtMs:2500};const pin={policyId:"policy-1",policyVersion:"v1",tenantId:"t-1",eventId:"e-1",consumer:"c-1",issuer:"issuer-1",anchorId:"anchor-1",anchorKeyId:"root-1",anchorFingerprint:fingerprint,source:"tenant_policy_registry",status:"active",approvedAtMs:1100,expiresAtMs:80000,observedAtMs:1500,snapshotExpiresAtMs:2500};pin.policyFingerprint=sha(canonical(pin));return {scope:{tenantId:"t-1",eventId:"e-1",consumer:"c-1",purpose:"creator_data_rights_outbox_trust_anchor_pin_provenance_preflight"},anchor,pinSnapshot:pin,expectedAnchorFingerprint:fingerprint,expectedPinFingerprint:pin.policyFingerprint,nowMs:2000};};
test("binds pin snapshot and public-key fingerprint only as an untrusted candidate",async()=>{const r=await preflight(b());assert.equal(r.outcome,"trust_anchor_pin_provenance_candidate");assert.equal(r.pinSnapshotFingerprintConsistent,true);assert.equal(r.anchorPublicKeyFingerprintConsistent,true);assert.equal(r.expectedAnchorPinMatched,true);assert.equal(r.trustAnchorProvenanceVerified,false);assert.equal(r.rootTrustVerified,false);assert.equal(r.authorityVerified,false);assert.equal(r.executionAllowed,false);});
test("rejects extra keys and unsafe accessors",async()=>{let x=b();x.pinSnapshot.extra=true;assert.equal((await preflight(x)).code,"SHAPE_INVALID");x=b();Object.defineProperty(x.anchor,"keyId",{get(){throw Error("no")}});assert.equal((await preflight(x)).code,"SHAPE_INVALID");assert.equal((await preflight(null)).code,"INPUT_SHAPE");});
test("requires exact scope, issuer, anchor id and key id binding",async()=>{for(const mutate of [x=>x.scope.tenantId="other",x=>x.pinSnapshot.issuer="other",x=>x.pinSnapshot.anchorId="other",x=>x.pinSnapshot.anchorKeyId="other"]){const x=b();mutate(x);assert.equal((await preflight(x)).code,"SCOPE_OR_ANCHOR_BINDING_INVALID");}});
test("blocks unapproved source or inactive pin and anchor",async()=>{let x=b();x.pinSnapshot.source="unknown";assert.equal((await preflight(x)).code,"PIN_POLICY_INVALID");x=b();x.pinSnapshot.status="revoked";assert.equal((await preflight(x)).code,"PIN_POLICY_INVALID");x=b();x.anchor.status="inactive";assert.equal((await preflight(x)).code,"PIN_POLICY_INVALID");});
test("rejects stale, future, excessive and malformed time bounds",async()=>{let x=b();x.pinSnapshot.snapshotExpiresAtMs=1999;refresh(x);assert.equal((await preflight(x)).code,"PIN_FRESHNESS_INVALID");x=b();x.pinSnapshot.approvedAtMs=1600;x.pinSnapshot.observedAtMs=1500;refresh(x);assert.equal((await preflight(x)).code,"PIN_FRESHNESS_INVALID");x=b();x.pinSnapshot.snapshotExpiresAtMs=121501;refresh(x);assert.equal((await preflight(x)).code,"PIN_FRESHNESS_INVALID");x=b();x.pinSnapshot.snapshotExpiresAtMs=1800;refresh(x);assert.equal((await preflight(x)).code,"PIN_FRESHNESS_INVALID");x=b();x.anchor.expiresAtMs=1000;assert.equal((await preflight(x)).code,"ANCHOR_FRESHNESS_INVALID");});
test("requires expected anchor and canonical pin fingerprint matches",async()=>{let x=b();x.expectedAnchorFingerprint="d".repeat(64);assert.equal((await preflight(x)).code,"EXPECTED_ANCHOR_PIN_INVALID");x=b();x.pinSnapshot.policyFingerprint="e".repeat(64);assert.equal((await preflight(x)).code,"PIN_FINGERPRINT_MISMATCH");x=b();x.expectedPinFingerprint="f".repeat(64);assert.equal((await preflight(x)).code,"EXPECTED_PIN_FINGERPRINT_INVALID");});
test("does not claim trust, authority, revocation or execution",async()=>{const r=await preflight(b());for(const k of ["trustAnchorProvenanceVerified","rootTrustVerified","authorityVerified","keyTrustVerified","revocationVerified","sourceAuthorized","mutationPerformed","dispatchAttempted","executionAllowed"])assert.equal(r[k],false);});

test("pin approval and expiry cannot predate or outlive the anchor",async()=>{
 let x=b();x.pinSnapshot.approvedAtMs=900;refresh(x);
 assert.equal((await preflight(x)).code,"PIN_OUTLIVES_ANCHOR_INVALID");
 x=b();x.pinSnapshot.expiresAtMs=95000;refresh(x);
 assert.equal((await preflight(x)).code,"PIN_OUTLIVES_ANCHOR_INVALID");
 x=b();x.pinSnapshot.snapshotExpiresAtMs=3000;refresh(x);
 assert.equal((await preflight(x)).code,"PIN_OUTLIVES_ANCHOR_INVALID");
});
test("rejects malformed base64url and a public key whose raw fingerprint differs",async()=>{
 let x=b();x.anchor.publicKeyBase64Url="%%%";
 assert.equal((await preflight(x)).code,"ANCHOR_KEY_ENCODING_INVALID");
 x=b();x.anchor.publicKeyBase64Url=Buffer.from(new Uint8Array(32).fill(7)).toString("base64url");
 assert.equal((await preflight(x)).code,"ANCHOR_KEY_FINGERPRINT_MISMATCH");
});

test("rejects padded non-canonical base64url encodings",async()=>{
 const x=b();x.anchor.publicKeyBase64Url+="=";
 assert.equal((await preflight(x)).code,"ANCHOR_KEY_ENCODING_INVALID");
});

test("fails closed when hostile Proxy reflection traps throw",async()=>{
 const x=b();
 const outer=new Proxy(x,{ownKeys(){throw new Error("hostile ownKeys");}});
 assert.equal((await preflight(outer)).code,"INPUT_SHAPE");
 const nested=b();
 nested.scope=new Proxy(nested.scope,{getPrototypeOf(){throw new Error("hostile prototype");}});
 assert.equal((await preflight(nested)).code,"SHAPE_INVALID");
});
