import test from "node:test";
import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
import {creatorDataRightsOutboxTransactionReceiptPolicyBindingPreflight as preflight} from "../src/belybuz/orbit/creator-data-rights-outbox-transaction-receipt-policy-binding-preflight.js";
const wc=webcrypto,enc=new TextEncoder(),b64=b=>Buffer.from(b).toString("base64url");
const hash=async s=>[...new Uint8Array(await wc.subtle.digest("SHA-256",enc.encode(s)))].map(x=>x.toString(16).padStart(2,"0")).join("");
const hashBytes=async b=>[...new Uint8Array(await wc.subtle.digest("SHA-256",b))].map(x=>x.toString(16).padStart(2,"0")).join("");
const receiptCanon=r=>"prochelia-api:belybuz:receipt-canonical-fingerprint:v0.1\n"+JSON.stringify({receiptId:r.receiptId,transactionId:r.transactionId,tenantId:r.tenantId,eventId:r.eventId,consumer:r.consumer,requestFingerprint:r.requestFingerprint,idempotencyFingerprint:r.idempotencyFingerprint,planFingerprint:r.planFingerprint,outcome:r.outcome,recordedAtMs:r.recordedAtMs,commitMarker:r.commitMarker,rollbackMarker:r.rollbackMarker,issuerId:r.issuerId});
const keyCanon=k=>JSON.stringify({issuer:k.issuer,keyId:k.keyId,tenantId:k.tenantId,eventId:k.eventId,consumer:k.consumer,algorithm:k.algorithm,publicKeyBase64Url:k.publicKeyBase64Url,keyFingerprint:k.keyFingerprint,status:k.status,policyFingerprint:k.policyFingerprint,issuedAtMs:k.issuedAtMs,expiresAtMs:k.expiresAtMs,observedAtMs:k.observedAtMs,snapshotExpiresAtMs:k.snapshotExpiresAtMs});
const revCanon=v=>JSON.stringify({issuer:v.issuer,keyId:v.keyId,tenantId:v.tenantId,eventId:v.eventId,consumer:v.consumer,keyFingerprint:v.keyFingerprint,status:v.status,checkedAtMs:v.checkedAtMs,expiresAtMs:v.expiresAtMs,policyVersion:v.policyVersion});
const bundleCanon=b=>JSON.stringify({tenantId:b.tenantId,eventId:b.eventId,consumer:b.consumer,issuer:b.issuer,signerKeyId:b.signerKeyId,anchorKeyId:b.anchorKeyId,rootFingerprint:b.rootFingerprint,anchorFingerprint:b.anchorFingerprint,pinFingerprint:b.pinFingerprint,keySnapshotFingerprint:b.keySnapshotFingerprint,revocationFingerprint:b.revocationFingerprint,rootSignatureVerifiedCandidate:b.rootSignatureVerifiedCandidate,anchorPinMatchedCandidate:b.anchorPinMatchedCandidate,revocationFingerprintConsistentCandidate:b.revocationFingerprintConsistentCandidate,rootTrustVerified:b.rootTrustVerified,trustAnchorProvenanceVerified:b.trustAnchorProvenanceVerified,keyTrustVerified:b.keyTrustVerified,issuerAuthorized:b.issuerAuthorized,revocationVerified:b.revocationVerified,sourceAuthorized:b.sourceAuthorized});
const signedCanon=(r,e)=>JSON.stringify({schemaVersion:1,receiptCanonical:receiptCanon(r),receiptFingerprint:r.receiptFingerprint,signerKeyId:e.signerKeyId,signedAtMs:e.signedAtMs});
const policyCanon=p=>JSON.stringify({policyId:p.policyId,tenantId:p.tenantId,eventId:p.eventId,consumer:p.consumer,issuer:p.issuer,version:p.version,status:p.status,effectiveAtMs:p.effectiveAtMs,expiresAtMs:p.expiresAtMs,observedAtMs:p.observedAtMs,snapshotExpiresAtMs:p.snapshotExpiresAtMs,rulesFingerprint:p.rulesFingerprint});
async function build(){
 const policy={policyId:"policy-1",tenantId:"t-1",eventId:"e-1",consumer:"c-1",issuer:"issuer-1",version:"v1",status:"active",effectiveAtMs:900,expiresAtMs:5000,observedAtMs:950,snapshotExpiresAtMs:2000,rulesFingerprint:"a".repeat(64),policyFingerprint:"0".repeat(64)};
 policy.policyFingerprint=await hash(policyCanon(policy));
 const kp=await wc.subtle.generateKey({name:"Ed25519"},true,["sign","verify"]),pub=await wc.subtle.exportKey("raw",kp.publicKey),pub64=b64(pub),keyFp=await hashBytes(pub);
 const scope={tenantId:"t-1",eventId:"e-1",consumer:"c-1",purpose:"creator_data_rights_outbox_transaction_receipt_signature_preflight"};
 const receipt={receiptId:"rcpt-1",transactionId:"tx-1",tenantId:"t-1",eventId:"e-1",consumer:"c-1",requestFingerprint:"a".repeat(64),idempotencyFingerprint:"b".repeat(64),planFingerprint:"c".repeat(64),outcome:"committed",recordedAtMs:1000,commitMarker:true,rollbackMarker:false,issuerId:"issuer-1",receiptFingerprint:"0".repeat(64)};
 receipt.receiptFingerprint=await hash(receiptCanon(receipt));
 const expectedReceipt={transactionId:"tx-1",planFingerprint:receipt.planFingerprint,requestFingerprint:receipt.requestFingerprint,idempotencyFingerprint:receipt.idempotencyFingerprint};
 const signerSnapshot={issuer:"issuer-1",keyId:"signer-1",tenantId:"t-1",eventId:"e-1",consumer:"c-1",algorithm:"Ed25519",publicKeyBase64Url:pub64,keyFingerprint:keyFp,status:"active",policyFingerprint:policy.policyFingerprint,issuedAtMs:500,expiresAtMs:5000,observedAtMs:900,snapshotExpiresAtMs:2500,snapshotFingerprint:"0".repeat(64)};
 signerSnapshot.snapshotFingerprint=await hash(keyCanon(signerSnapshot));
 const revocationSnapshot={issuer:"issuer-1",keyId:"signer-1",tenantId:"t-1",eventId:"e-1",consumer:"c-1",keyFingerprint:keyFp,status:"not_revoked",checkedAtMs:950,expiresAtMs:2500,policyVersion:"v1",revocationFingerprint:"0".repeat(64)};
 revocationSnapshot.revocationFingerprint=await hash(revCanon(revocationSnapshot));
 const trustBundle={tenantId:"t-1",eventId:"e-1",consumer:"c-1",issuer:"issuer-1",signerKeyId:"signer-1",anchorKeyId:"root-1",rootFingerprint:"e".repeat(64),anchorFingerprint:"e".repeat(64),pinFingerprint:"f".repeat(64),keySnapshotFingerprint:signerSnapshot.snapshotFingerprint,revocationFingerprint:revocationSnapshot.revocationFingerprint,rootSignatureVerifiedCandidate:true,anchorPinMatchedCandidate:true,revocationFingerprintConsistentCandidate:true,rootTrustVerified:false,trustAnchorProvenanceVerified:false,keyTrustVerified:false,issuerAuthorized:false,revocationVerified:false,sourceAuthorized:false,bundleFingerprint:"0".repeat(64)};
 trustBundle.bundleFingerprint=await hash(bundleCanon(trustBundle));
 const expectedTrust={anchorKeyId:trustBundle.anchorKeyId,anchorFingerprint:trustBundle.anchorFingerprint,pinFingerprint:trustBundle.pinFingerprint,keySnapshotFingerprint:trustBundle.keySnapshotFingerprint,revocationFingerprint:trustBundle.revocationFingerprint,bundleFingerprint:trustBundle.bundleFingerprint};
 const signatureEnvelope={signerKeyId:"signer-1",signedAtMs:1000,signature:""};
 signatureEnvelope.signature=b64(await wc.subtle.sign({name:"Ed25519"},kp.privateKey,enc.encode(signedCanon(receipt,signatureEnvelope))));
 return {receiptInput:{scope,receipt,expectedReceipt,signatureEnvelope,signerSnapshot,revocationSnapshot,trustBundle,expectedTrust,nowMs:1100},policySnapshot:policy,expectedPolicy:{policyId:policy.policyId,version:policy.version,rulesFingerprint:policy.rulesFingerprint,policyFingerprint:policy.policyFingerprint},nowMs:1100};
}
test("valid signed receipt binds to canonical policy snapshot without claiming authority",async()=>{const x=await build(),r=await preflight(x);assert.equal(r.outcome,"receipt_policy_binding_candidate");assert.equal(r.policyFingerprintConsistent,true);assert.equal(r.policyBound,true);assert.equal(r.policySnapshotFreshCandidate,true);assert.equal(r.policyCurrent,false);assert.equal(r.receiptSignatureVerified,true);assert.equal(r.receiptAuthenticityVerified,false);assert.equal(r.issuerAuthorized,false);assert.equal(r.revocationVerified,false);assert.equal(r.executionAllowed,false);assert.equal(r.mutationPerformed,false)});
test("missing or invalid receipt signature candidate is rejected",async()=>{const x=await build();x.receiptInput.signatureEnvelope.signature="A".repeat(86);const r=await preflight(x);assert.equal(r.outcome,"blocked");assert.equal(r.code,"RECEIPT_SIGNATURE_CANDIDATE_REQUIRED");assert.equal(r.executionAllowed,false)});
test("expired, not-yet-effective and inverted policy windows are rejected",async()=>{let x=await build();x.policySnapshot.expiresAtMs=999;assert.equal((await preflight(x)).code,"POLICY_STALE_OR_EXPIRED");x=await build();x.policySnapshot.effectiveAtMs=1200;assert.equal((await preflight(x)).code,"POLICY_STALE_OR_EXPIRED");x=await build();x.policySnapshot.effectiveAtMs=1400;x.policySnapshot.expiresAtMs=1300;x.policySnapshot.policyFingerprint=await hash(policyCanon(x.policySnapshot));x.expectedPolicy.policyFingerprint=x.policySnapshot.policyFingerprint;assert.equal((await preflight(x)).code,"POLICY_STALE_OR_EXPIRED")});
test("policy snapshot expiry must be strictly after observation",async()=>{const x=await build();x.policySnapshot.snapshotExpiresAtMs=x.policySnapshot.observedAtMs;assert.equal((await preflight(x)).code,"POLICY_STALE_OR_EXPIRED")});
test("policy and receipt-signature preflights must share the same trusted clock value",async()=>{const x=await build();x.nowMs=1300;x.receiptInput.nowMs=1100;assert.equal((await preflight(x)).code,"CLOCK_BINDING_INVALID")});
test("policy fingerprint and expected tuple mismatches are rejected",async()=>{let x=await build();x.policySnapshot.rulesFingerprint="b".repeat(64);assert.equal((await preflight(x)).code,"EXPECTED_POLICY_MISMATCH");x=await build();x.expectedPolicy.version="v2";assert.equal((await preflight(x)).code,"EXPECTED_POLICY_MISMATCH")});
test("signer policy and tenant/event/consumer/issuer bindings are mandatory",async()=>{let x=await build();x.receiptInput.signerSnapshot.policyFingerprint="d".repeat(64);assert.equal((await preflight(x)).code,"SIGNER_POLICY_BINDING_INVALID");x=await build();x.policySnapshot.tenantId="tenant-other";x.policySnapshot.policyFingerprint=await hash(policyCanon(x.policySnapshot));x.expectedPolicy.policyFingerprint=x.policySnapshot.policyFingerprint;assert.equal((await preflight(x)).code,"SIGNER_POLICY_BINDING_INVALID")});
test("hostile policy accessors are rejected without invoking getters",async()=>{const x=await build();let touched=0;Object.defineProperty(x.policySnapshot,"policyId",{enumerable:true,configurable:true,get(){touched++;return "policy-1"}});const r=await preflight(x);assert.equal(r.outcome,"blocked");assert.equal(touched,0)});
test("hostile root and nested receipt input proxies fail closed",async()=>{const x=await build();const root=new Proxy(x,{ownKeys(){throw Error("trap")}});assert.equal((await preflight(root)).code,"INPUT_SHAPE");const y=await build();y.receiptInput=new Proxy(y.receiptInput,{ownKeys(){throw Error("nested trap")}});assert.equal((await preflight(y)).code,"RECEIPT_INPUT_SHAPE_INVALID")});

test("policy snapshots reject stale observations beyond the bounded freshness window",async()=>{
 const x=await build();
 x.policySnapshot.observedAtMs=0;
 x.policySnapshot.expiresAtMs=200000;
 x.policySnapshot.snapshotExpiresAtMs=120001;
 x.policySnapshot.policyFingerprint=await hash(policyCanon(x.policySnapshot));
 x.expectedPolicy.policyFingerprint=x.policySnapshot.policyFingerprint;
 assert.equal((await preflight(x)).code,"POLICY_STALE_OR_EXPIRED");
});
test("policy issuer, event and consumer must each match the signed-key scope",async()=>{
 for(const field of ["issuer","eventId","consumer"]){
  const x=await build();
  x.policySnapshot[field]="other-"+field;
  x.policySnapshot.policyFingerprint=await hash(policyCanon(x.policySnapshot));
  Object.assign(x.expectedPolicy,{policyFingerprint:x.policySnapshot.policyFingerprint});
  assert.equal((await preflight(x)).code,"SIGNER_POLICY_BINDING_INVALID",field);
 }
});
test("policy snapshots reject unexpected own fields and unsafe numeric clocks",async()=>{
 let x=await build();
 x.policySnapshot.extra="unexpected";
 assert.equal((await preflight(x)).code,"POLICY_SHAPE_INVALID");
 x=await build();
 x.nowMs=Number.MAX_SAFE_INTEGER+1;
 x.receiptInput.nowMs=x.nowMs;
 assert.equal((await preflight(x)).code,"POLICY_VALUE_INVALID");
});

test("policy and snapshot expiry are exclusive at the exact current-time boundary",async()=>{
 let x=await build();
 x.policySnapshot.expiresAtMs=x.nowMs;
 x.policySnapshot.policyFingerprint=await hash(policyCanon(x.policySnapshot));
 x.expectedPolicy.policyFingerprint=x.policySnapshot.policyFingerprint;
 assert.equal((await preflight(x)).code,"POLICY_STALE_OR_EXPIRED");
 x=await build();
 x.policySnapshot.snapshotExpiresAtMs=x.nowMs;
 x.policySnapshot.policyFingerprint=await hash(policyCanon(x.policySnapshot));
 x.expectedPolicy.policyFingerprint=x.policySnapshot.policyFingerprint;
 assert.equal((await preflight(x)).code,"POLICY_STALE_OR_EXPIRED");
});
test("a policy snapshot with an exactly 120-second validity interval is accepted only as a candidate",async()=>{
 const x=await build();
 x.policySnapshot.observedAtMs=950;
 x.policySnapshot.snapshotExpiresAtMs=120950;
 x.policySnapshot.expiresAtMs=130000;
 x.policySnapshot.policyFingerprint=await hash(policyCanon(x.policySnapshot));
 x.expectedPolicy.policyFingerprint=x.policySnapshot.policyFingerprint;
 x.receiptInput.signerSnapshot.policyFingerprint=x.policySnapshot.policyFingerprint;
 x.receiptInput.signerSnapshot.snapshotFingerprint=await hash(keyCanon(x.receiptInput.signerSnapshot));
 x.receiptInput.trustBundle.keySnapshotFingerprint=x.receiptInput.signerSnapshot.snapshotFingerprint;
 x.receiptInput.trustBundle.bundleFingerprint=await hash(bundleCanon(x.receiptInput.trustBundle));
 x.receiptInput.expectedTrust.keySnapshotFingerprint=x.receiptInput.signerSnapshot.snapshotFingerprint;
 x.receiptInput.expectedTrust.bundleFingerprint=x.receiptInput.trustBundle.bundleFingerprint;
 const r=await preflight(x);
 assert.equal(r.outcome,"receipt_policy_binding_candidate",JSON.stringify(r));
 assert.equal(r.policySnapshotFreshCandidate,true);
 assert.equal(r.policyCurrent,false);
 assert.equal(r.issuerAuthorized,false);
 assert.equal(r.executionAllowed,false);
});
