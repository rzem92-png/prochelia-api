import test from "node:test";
import assert from "node:assert/strict";
import { creatorDataRightsOutboxRootChainRevocationDigestBundlePreflight as preflight } from "../src/belybuz/orbit/creator-data-rights-outbox-root-chain-revocation-digest-bundle-preflight.js";

const build=()=>({
 scope:{tenantId:"t-1",eventId:"e-1",consumer:"c-1",purpose:"creator_data_rights_outbox_root_chain_revocation_digest_bundle_preflight"},
 rootChainCandidate:{rootChainBound:true,signatureVerified:true,keySnapshotFingerprintConsistent:true,rootSignatureVerified:true,keySnapshotFingerprint:"b".repeat(64),rootTrustVerified:false,keyTrustVerified:false,revocationVerified:false,sourceAuthorized:false},
 keyRef:{issuer:"i-1",keyId:"k-1",tenantId:"t-1",eventId:"e-1",consumer:"c-1",keyFingerprint:"a".repeat(64),snapshotFingerprint:"b".repeat(64)},
 revocationSnapshot:{issuer:"i-1",keyId:"k-1",tenantId:"t-1",eventId:"e-1",consumer:"c-1",keyFingerprint:"a".repeat(64),status:"not_revoked",checkedAtMs:100,expiresAtMs:200,policyVersion:"p1",revocationFingerprint:"c".repeat(64)},
 revocationDigestCandidate:{outcome:"revocation_snapshot_fingerprint_candidate",revocationFingerprintConsistent:true,revocationVerified:false,authorityVerified:false,statusCandidate:"not_revoked",revocationFingerprint:"c".repeat(64),scopeBound:true,mutationPerformed:false,retryPermitted:false,dispatchAttempted:false,executionAllowed:false},
 nowMs:150
});
test("bundle candidate binds root key snapshot and revocation digest without granting trust",()=>{
 const r=preflight(build());
 assert.equal(r.outcome,"root_chain_revocation_digest_bundle_candidate");
 assert.equal(r.revocationEvidenceBundleBound,true);
 assert.equal(r.rootTrustVerified,false); assert.equal(r.keyTrustVerified,false);
 assert.equal(r.revocationVerified,false); assert.equal(r.authorityVerified,false);
 assert.equal(r.sourceAuthorized,false); assert.equal(r.executionAllowed,false);
});
test("revocation fingerprint must match both snapshot and digest candidate",()=>{
 let x=build(); x.revocationDigestCandidate.revocationFingerprint="d".repeat(64);
 assert.equal(preflight(x).code,"REVOCATION_DIGEST_CANDIDATE_INVALID");
 x=build(); x.revocationSnapshot.revocationFingerprint="d".repeat(64);
 assert.equal(preflight(x).code,"REVOCATION_DIGEST_CANDIDATE_INVALID");
});
test("key snapshot fingerprint must match root-chain candidate",()=>{
 const x=build(); x.rootChainCandidate.keySnapshotFingerprint="d".repeat(64);
 assert.equal(preflight(x).code,"CROSS_BINDING_INVALID");
});
test("tenant, event, consumer, issuer and key cross-binding is mandatory",()=>{
 let x=build(); x.revocationSnapshot.issuer="other";
 assert.equal(preflight(x).code,"CROSS_BINDING_INVALID");
 x=build(); x.keyRef.keyFingerprint="d".repeat(64);
 assert.equal(preflight(x).code,"CROSS_BINDING_INVALID");
 x=build(); x.scope.tenantId="t-2";
 assert.equal(preflight(x).code,"CROSS_BINDING_INVALID");
 x=build(); x.revocationSnapshot.eventId="e-2";
 assert.equal(preflight(x).code,"CROSS_BINDING_INVALID");
});
test("invalid component flags and revoked or unknown states block",()=>{
 let x=build(); x.rootChainCandidate.rootSignatureVerified=false;
 assert.equal(preflight(x).code,"ROOT_CHAIN_CANDIDATE_INVALID");
 x=build(); x.revocationDigestCandidate.authorityVerified=true;
 assert.equal(preflight(x).code,"REVOCATION_DIGEST_CANDIDATE_INVALID");
 x=build(); x.revocationSnapshot.status="revoked"; x.revocationDigestCandidate.statusCandidate="revoked";
 assert.equal(preflight(x).code,"KEY_REVOKED");
 x=build(); x.revocationSnapshot.status="unknown"; x.revocationDigestCandidate.statusCandidate="unknown";
 assert.equal(preflight(x).code,"REVOCATION_STATUS_BLOCKED");
});
test("stale, future, reversed and excessive freshness windows block",()=>{
 for(const mutate of [r=>r.checkedAtMs=151,r=>r.expiresAtMs=149,r=>r.expiresAtMs=100,r=>r.expiresAtMs=120101]){
  const x=build(); mutate(x.revocationSnapshot);
  assert.equal(preflight(x).code,"FRESHNESS_INVALID");
 }
});
test("strict own-data-property schemas reject unknown keys, accessors and hostile proxies",()=>{
 let x=build(); x.keyRef.extra=true; assert.equal(preflight(x).code,"SHAPE_INVALID");
 x=build(); Object.defineProperty(x.keyRef,"issuer",{enumerable:true,get(){throw new Error("getter");}});
 assert.equal(preflight(x).code,"SHAPE_INVALID");
 const hostile=new Proxy({}, {ownKeys(){throw new Error("proxy");}});
 assert.equal(preflight(hostile).code,"INPUT_SHAPE");
 assert.equal(preflight(null).code,"INPUT_SHAPE");
});

test("revocation digest preflight output composes directly into the root-chain bundle",async()=>{
 const wc=globalThis.crypto??(await import("node:crypto")).webcrypto;
 const snapshot={issuer:"i-1",keyId:"k-1",tenantId:"t-1",eventId:"e-1",consumer:"c-1",keyFingerprint:"a".repeat(64),status:"not_revoked",checkedAtMs:100,expiresAtMs:200,policyVersion:"p1",revocationFingerprint:"0".repeat(64)};
 const canonical=JSON.stringify({issuer:snapshot.issuer,keyId:snapshot.keyId,tenantId:snapshot.tenantId,eventId:snapshot.eventId,consumer:snapshot.consumer,keyFingerprint:snapshot.keyFingerprint,status:snapshot.status,checkedAtMs:snapshot.checkedAtMs,expiresAtMs:snapshot.expiresAtMs,policyVersion:snapshot.policyVersion});
 snapshot.revocationFingerprint=[...new Uint8Array(await wc.subtle.digest("SHA-256",new TextEncoder().encode(canonical)))].map(v=>v.toString(16).padStart(2,"0")).join("");
 const {creatorDataRightsOutboxRevocationSnapshotCanonicalFingerprintPreflight}=await import("../src/belybuz/orbit/creator-data-rights-outbox-revocation-snapshot-canonical-fingerprint-preflight.js");
 const digest=await creatorDataRightsOutboxRevocationSnapshotCanonicalFingerprintPreflight({
  scope:{tenantId:"t-1",eventId:"e-1",consumer:"c-1",purpose:"creator_data_rights_outbox_revocation_snapshot_canonical_fingerprint_preflight"},
  snapshot,expectedFingerprint:snapshot.revocationFingerprint,nowMs:150
 });
 assert.equal(digest.revocationFingerprint,snapshot.revocationFingerprint);
 const x=build();
 x.revocationSnapshot=snapshot;
 x.revocationDigestCandidate=digest;
 assert.equal(preflight(x).outcome,"root_chain_revocation_digest_bundle_candidate");
});
