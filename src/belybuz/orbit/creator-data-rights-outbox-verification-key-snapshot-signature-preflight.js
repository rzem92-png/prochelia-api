/** Outbox verification-key snapshot signature preflight. Trust-anchor provenance remains unverified. */
const INPUT=["scope","snapshotEnvelope","trustAnchor","expectedAnchorFingerprint","expectedSnapshotFingerprint","nowMs"];
const SCOPE=["tenantId","eventId","consumer","purpose"];
const SNAP=["issuer","keyId","tenantId","eventId","consumer","algorithm","publicKeyBase64Url","keyFingerprint","status","policyFingerprint","issuedAtMs","expiresAtMs","observedAtMs","snapshotExpiresAtMs","signerKeyId","snapshotFingerprint","signature"];
const ANCHOR=["anchorId","issuer","keyId","tenantId","eventId","consumer","algorithm","publicKeyBase64Url","fingerprint","status","purpose","issuedAtMs","expiresAtMs","observedAtMs","snapshotExpiresAtMs"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const B64=/^[A-Za-z0-9_-]+$/;
const tm=v=>Number.isSafeInteger(v)&&v>=0;
const blocked=code=>({outcome:"blocked",code,keySnapshotSignatureVerified:false,snapshotFingerprintConsistent:false,keyFingerprintConsistent:false,anchorPinMatched:false,trustAnchorProvenanceVerified:false,keyTrustVerified:false,issuerAuthorized:false,revocationVerified:false,mutationPerformed:false,dispatchAttempted:false,executionAllowed:false});
function snapshot(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return null;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return null;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return null;const out=Object.create(null);for(const k of keys){const d=Object.getOwnPropertyDescriptor(v,k);if(!d||!Object.hasOwn(d,"value")||!d.enumerable)return null;out[k]=d.value}return out}catch{return null}}
const id=v=>typeof v==="string"&&ID.test(v),hash=v=>typeof v==="string"&&HASH.test(v);
function decode(v){try{if(typeof v!=="string"||!B64.test(v))return null;const padded=v.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(v.length/4)*4,"=");const bin=atob(padded);const out=Uint8Array.from(bin,c=>c.charCodeAt(0));const canonical=btoa(String.fromCharCode(...out)).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");return canonical===v?out:null}catch{return null}}
function fpCanonical(k){return JSON.stringify({issuer:k.issuer,keyId:k.keyId,tenantId:k.tenantId,eventId:k.eventId,consumer:k.consumer,algorithm:k.algorithm,publicKeyBase64Url:k.publicKeyBase64Url,keyFingerprint:k.keyFingerprint,status:k.status,policyFingerprint:k.policyFingerprint,issuedAtMs:k.issuedAtMs,expiresAtMs:k.expiresAtMs,observedAtMs:k.observedAtMs,snapshotExpiresAtMs:k.snapshotExpiresAtMs})}
function signedCanonical(k){return JSON.stringify({schemaVersion:1,issuer:k.issuer,keyId:k.keyId,tenantId:k.tenantId,eventId:k.eventId,consumer:k.consumer,algorithm:k.algorithm,publicKeyBase64Url:k.publicKeyBase64Url,keyFingerprint:k.keyFingerprint,status:k.status,policyFingerprint:k.policyFingerprint,issuedAtMs:k.issuedAtMs,expiresAtMs:k.expiresAtMs,observedAtMs:k.observedAtMs,snapshotExpiresAtMs:k.snapshotExpiresAtMs,signerKeyId:k.signerKeyId,snapshotFingerprint:k.snapshotFingerprint})}
async function sha256(bytes){const d=await globalThis.crypto.subtle.digest("SHA-256",bytes);return [...new Uint8Array(d)].map(v=>v.toString(16).padStart(2,"0")).join("")}
async function evaluate(x){
 const root=snapshot(x,INPUT);if(!root)return blocked("INPUT_SHAPE");
 const s=snapshot(root.scope,SCOPE),k=snapshot(root.snapshotEnvelope,SNAP),a=snapshot(root.trustAnchor,ANCHOR);
 const expectedAnchor=root.expectedAnchorFingerprint,expectedSnapshot=root.expectedSnapshotFingerprint,nowMs=root.nowMs;
 if(!s||!k||!a)return blocked("SHAPE_INVALID");
 const ids=[s.tenantId,s.eventId,s.consumer,s.purpose,k.issuer,k.keyId,k.tenantId,k.eventId,k.consumer,k.algorithm,k.status,k.signerKeyId,a.anchorId,a.issuer,a.keyId,a.tenantId,a.eventId,a.consumer,a.algorithm,a.status,a.purpose];
 const hashes=[k.keyFingerprint,k.policyFingerprint,k.snapshotFingerprint,a.fingerprint,expectedAnchor,expectedSnapshot];
 const times=[k.issuedAtMs,k.expiresAtMs,k.observedAtMs,k.snapshotExpiresAtMs,a.issuedAtMs,a.expiresAtMs,a.observedAtMs,a.snapshotExpiresAtMs,nowMs];
 if(!ids.every(id)||!hashes.every(hash)||!times.every(tm))return blocked("VALUE_INVALID");
 if(s.purpose!=="creator_data_rights_outbox_verification_key_snapshot_signature_preflight"||a.purpose!=="creator_data_rights_outbox_key_snapshot_signer")return blocked("PURPOSE_INVALID");
 if(k.algorithm!=="Ed25519"||a.algorithm!=="Ed25519"||k.status!=="active"||a.status!=="active")return blocked("KEY_POLICY_INVALID");
 if(["tenantId","eventId","consumer"].some(v=>s[v]!==k[v]||s[v]!==a[v])||k.issuer!==a.issuer||k.signerKeyId!==a.keyId)return blocked("SCOPE_OR_SIGNER_BINDING_INVALID");
 if(k.snapshotFingerprint!==expectedSnapshot)return blocked("EXPECTED_SNAPSHOT_FINGERPRINT_INVALID");
 if(k.issuedAtMs>nowMs+30000||k.expiresAtMs<=nowMs||k.expiresAtMs<=k.issuedAtMs||k.expiresAtMs-k.issuedAtMs>30*24*60*60*1000||k.observedAtMs>nowMs+30000||k.snapshotExpiresAtMs<=nowMs||k.snapshotExpiresAtMs-k.observedAtMs>120000||k.snapshotExpiresAtMs>k.expiresAtMs)return blocked("SNAPSHOT_TIME_INVALID");
 if(a.issuedAtMs>nowMs+30000||a.expiresAtMs<=nowMs||a.expiresAtMs<=a.issuedAtMs||a.observedAtMs>nowMs+30000||a.snapshotExpiresAtMs<=nowMs||a.snapshotExpiresAtMs-a.observedAtMs>120000||a.snapshotExpiresAtMs>a.expiresAtMs)return blocked("ANCHOR_TIME_INVALID");
 if(k.issuedAtMs<a.issuedAtMs||k.issuedAtMs>a.expiresAtMs||k.observedAtMs<a.issuedAtMs||k.observedAtMs>a.expiresAtMs)return blocked("ANCHOR_NOT_VALID_FOR_SNAPSHOT");
 if(a.fingerprint!==expectedAnchor)return blocked("ANCHOR_PIN_BINDING_INVALID");
 try{
  if(!globalThis.crypto?.subtle||!globalThis.TextEncoder)return blocked("CRYPTO_UNAVAILABLE");
  const anchorBytes=decode(a.publicKeyBase64Url),keyBytes=decode(k.publicKeyBase64Url),sig=decode(k.signature);
  if(!anchorBytes||anchorBytes.length!==32||!keyBytes||keyBytes.length!==32||!sig||sig.length!==64)return blocked("KEY_OR_SIGNATURE_ENCODING_INVALID");
  if(await sha256(anchorBytes)!==a.fingerprint)return blocked("ANCHOR_FINGERPRINT_MISMATCH");
  if(await sha256(keyBytes)!==k.keyFingerprint)return blocked("KEY_FINGERPRINT_MISMATCH");
  if(await sha256(new TextEncoder().encode(fpCanonical(k)))!==k.snapshotFingerprint)return blocked("SNAPSHOT_FINGERPRINT_MISMATCH");
  const anchorKey=await globalThis.crypto.subtle.importKey("raw",anchorBytes,{name:"Ed25519"},false,["verify"]);
  const ok=await globalThis.crypto.subtle.verify({name:"Ed25519"},anchorKey,sig,new TextEncoder().encode(signedCanonical(k)));
  if(!ok)return blocked("KEY_SNAPSHOT_SIGNATURE_INVALID");
 }catch{return blocked("SIGNATURE_VERIFICATION_FAILED")}
 return {outcome:"key_snapshot_signature_candidate",keySnapshotSignatureVerified:true,snapshotFingerprintConsistent:true,keyFingerprintConsistent:true,anchorPinMatched:true,trustAnchorProvenanceVerified:false,keyTrustVerified:false,issuerAuthorized:false,revocationVerified:false,scopeBound:true,mutationPerformed:false,dispatchAttempted:false,executionAllowed:false};
}
export async function creatorDataRightsOutboxVerificationKeySnapshotSignaturePreflight(input){try{return await evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
