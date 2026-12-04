/** Policy snapshot binding for signed transaction receipt candidates. Never grants issuer trust or execution authority. */
import {creatorDataRightsOutboxTransactionReceiptSignaturePreflight as receiptSignaturePreflight} from "./creator-data-rights-outbox-transaction-receipt-signature-preflight.js";
const INPUT=["receiptInput","policySnapshot","expectedPolicy","nowMs"];
const RECEIPT_INPUT=["scope","receipt","expectedReceipt","signatureEnvelope","signerSnapshot","revocationSnapshot","trustBundle","expectedTrust","nowMs"];
const KEY=["issuer","keyId","tenantId","eventId","consumer","algorithm","publicKeyBase64Url","keyFingerprint","status","policyFingerprint","issuedAtMs","expiresAtMs","observedAtMs","snapshotExpiresAtMs","snapshotFingerprint"];
const POLICY=["policyId","tenantId","eventId","consumer","issuer","version","status","effectiveAtMs","expiresAtMs","observedAtMs","snapshotExpiresAtMs","rulesFingerprint","policyFingerprint"];
const EXPECTED=["policyId","version","rulesFingerprint","policyFingerprint"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/,HASH=/^[a-f0-9]{64}$/;
const blocked=code=>({outcome:"blocked",code,policyFingerprintConsistent:false,policyBound:false,policyCurrent:false,policySnapshotFreshCandidate:false,receiptSignatureVerified:false,receiptAuthenticityVerified:false,issuerAuthorized:false,revocationVerified:false,sourceAuthorized:false,mutationPerformed:false,retryPermitted:false,dispatchAttempted:false,executionAllowed:false});
function snap(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return null;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return null;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return null;const out=Object.create(null);for(const k of keys){const d=Object.getOwnPropertyDescriptor(v,k);if(!d||!Object.hasOwn(d,"value")||!d.enumerable)return null;out[k]=d.value}return out}catch{return null}}
const canonical=p=>JSON.stringify({policyId:p.policyId,tenantId:p.tenantId,eventId:p.eventId,consumer:p.consumer,issuer:p.issuer,version:p.version,status:p.status,effectiveAtMs:p.effectiveAtMs,expiresAtMs:p.expiresAtMs,observedAtMs:p.observedAtMs,snapshotExpiresAtMs:p.snapshotExpiresAtMs,rulesFingerprint:p.rulesFingerprint});
async function digest(s){const bytes=await globalThis.crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,"0")).join("")}
async function evaluate(x){
 const root=snap(x,INPUT);if(!root)return blocked("INPUT_SHAPE");
 const p=snap(root.policySnapshot,POLICY),e=snap(root.expectedPolicy,EXPECTED),now=root.nowMs;
 if(!p||!e)return blocked("POLICY_SHAPE_INVALID");
 if(![p.policyId,p.tenantId,p.eventId,p.consumer,p.issuer,p.version,p.status].every(v=>typeof v==="string"&&ID.test(v))||![p.rulesFingerprint,p.policyFingerprint].every(v=>typeof v==="string"&&HASH.test(v))||![p.effectiveAtMs,p.expiresAtMs,p.observedAtMs,p.snapshotExpiresAtMs,now].every(v=>Number.isSafeInteger(v)&&v>=0))return blocked("POLICY_VALUE_INVALID");
 if(p.status!=="active")return blocked("POLICY_NOT_ACTIVE");
 if(p.effectiveAtMs>now||p.expiresAtMs<=now||p.expiresAtMs<=p.effectiveAtMs||p.observedAtMs>now||p.snapshotExpiresAtMs<=now||p.snapshotExpiresAtMs<=p.observedAtMs||p.snapshotExpiresAtMs-p.observedAtMs>120000||p.snapshotExpiresAtMs>p.expiresAtMs)return blocked("POLICY_STALE_OR_EXPIRED");
 if(e.policyId!==p.policyId||e.version!==p.version||e.rulesFingerprint!==p.rulesFingerprint||e.policyFingerprint!==p.policyFingerprint)return blocked("EXPECTED_POLICY_MISMATCH");
 try{if(!globalThis.crypto?.subtle||!globalThis.TextEncoder)return blocked("CRYPTO_UNAVAILABLE");if(await digest(canonical(p))!==p.policyFingerprint)return blocked("POLICY_FINGERPRINT_MISMATCH")}catch{return blocked("POLICY_FINGERPRINT_FAILED")}
 const ri=snap(root.receiptInput,RECEIPT_INPUT);if(!ri)return blocked("RECEIPT_INPUT_SHAPE_INVALID");
 if(ri.nowMs!==now)return blocked("CLOCK_BINDING_INVALID");
 const key=snap(ri.signerSnapshot,KEY);if(!key)return blocked("SIGNER_SNAPSHOT_SHAPE_INVALID");
 if(key.policyFingerprint!==p.policyFingerprint||key.tenantId!==p.tenantId||key.eventId!==p.eventId||key.consumer!==p.consumer||key.issuer!==p.issuer)return blocked("SIGNER_POLICY_BINDING_INVALID");
 const sig=await receiptSignaturePreflight(ri);
 if(sig.outcome!=="receipt_signature_candidate")return blocked("RECEIPT_SIGNATURE_CANDIDATE_REQUIRED");
 return {outcome:"receipt_policy_binding_candidate",policyFingerprintConsistent:true,policyBound:true,policyCurrent:false,policySnapshotFreshCandidate:true,receiptSignatureVerified:true,receiptAuthenticityVerified:false,issuerAuthorized:false,revocationVerified:false,sourceAuthorized:false,mutationPerformed:false,retryPermitted:false,dispatchAttempted:false,executionAllowed:false};
}
export async function creatorDataRightsOutboxTransactionReceiptPolicyBindingPreflight(input){try{return await evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
