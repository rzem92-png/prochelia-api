import {canonicalJson} from "./canonical-json-preflight.js";
/** Trust-anchor pin/provenance metadata consistency candidate; trust remains unverified. */
const INPUT=["scope","anchor","pinSnapshot","expectedAnchorFingerprint","expectedPinFingerprint","nowMs"];
const SCOPE=["tenantId","eventId","consumer","purpose"];
const ANCHOR=["anchorId","issuer","keyId","tenantId","eventId","consumer","algorithm","publicKeyBase64Url","fingerprint","status","purpose","issuedAtMs","expiresAtMs","observedAtMs","snapshotExpiresAtMs"];
const PIN=["policyId","policyVersion","tenantId","eventId","consumer","issuer","anchorId","anchorKeyId","anchorFingerprint","source","status","approvedAtMs","expiresAtMs","observedAtMs","snapshotExpiresAtMs","policyFingerprint"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const SOURCES=["tenant_policy_registry","external_key_registry","manual_pin_record"];
const tm=v=>Number.isSafeInteger(v)&&v>=0;
const blocked=code=>({outcome:"blocked",code,pinSnapshotFingerprintConsistent:false,anchorPublicKeyFingerprintConsistent:false,expectedAnchorPinMatched:false,scopeBound:false,trustAnchorProvenanceVerified:false,rootTrustVerified:false,authorityVerified:false,keyTrustVerified:false,revocationVerified:false,sourceAuthorized:false,mutationPerformed:false,dispatchAttempted:false,executionAllowed:false});
function snapshotExact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return null;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return null;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return null;const out=Object.create(null);for(const k of keys){const d=Object.getOwnPropertyDescriptor(v,k);if(!d||!Object.hasOwn(d,"value")||!d.enumerable)return null;out[k]=d.value}return out}catch{return null}}
const id=v=>typeof v==="string"&&ID.test(v),hash=v=>typeof v==="string"&&HASH.test(v);
function decode(v){try{if(typeof v!=="string"||v.length!==43||!/^[A-Za-z0-9_-]{43}$/.test(v))return null;const padded=v.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(v.length/4)*4,"=");const bin=atob(padded),out=Uint8Array.from(bin,c=>c.charCodeAt(0));const canonical=btoa(String.fromCharCode(...out)).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");return canonical===v?out:null}catch{return null}}
function canonicalPin(p){return canonicalJson({policyId:p.policyId,policyVersion:p.policyVersion,tenantId:p.tenantId,eventId:p.eventId,consumer:p.consumer,issuer:p.issuer,anchorId:p.anchorId,anchorKeyId:p.anchorKeyId,anchorFingerprint:p.anchorFingerprint,source:p.source,status:p.status,approvedAtMs:p.approvedAtMs,expiresAtMs:p.expiresAtMs,observedAtMs:p.observedAtMs,snapshotExpiresAtMs:p.snapshotExpiresAtMs})}
async function sha256(bytes){const d=await globalThis.crypto.subtle.digest("SHA-256",bytes);return [...new Uint8Array(d)].map(v=>v.toString(16).padStart(2,"0")).join("")}
async function evaluate(x){
 const root=snapshotExact(x,INPUT);if(!root)return blocked("INPUT_SHAPE");
 const scope=snapshotExact(root.scope,SCOPE),a=snapshotExact(root.anchor,ANCHOR),p=snapshotExact(root.pinSnapshot,PIN),expectedAnchor=root.expectedAnchorFingerprint,expectedPin=root.expectedPinFingerprint,nowMs=root.nowMs;
 if(!scope||!a||!p)return blocked("SHAPE_INVALID");
 const ids=[scope.tenantId,scope.eventId,scope.consumer,scope.purpose,a.anchorId,a.issuer,a.keyId,a.tenantId,a.eventId,a.consumer,a.algorithm,a.status,a.purpose,p.policyId,p.policyVersion,p.tenantId,p.eventId,p.consumer,p.issuer,p.anchorId,p.anchorKeyId,p.source,p.status];
 const hashes=[a.fingerprint,p.anchorFingerprint,p.policyFingerprint,expectedAnchor,expectedPin];
 const times=[a.issuedAtMs,a.expiresAtMs,a.observedAtMs,a.snapshotExpiresAtMs,p.approvedAtMs,p.expiresAtMs,p.observedAtMs,p.snapshotExpiresAtMs,nowMs];
 if(!ids.every(id)||!hashes.every(hash)||!times.every(tm))return blocked("VALUE_INVALID");
 if(scope.purpose!=="creator_data_rights_outbox_trust_anchor_pin_provenance_preflight"||a.purpose!=="creator_data_rights_outbox_key_snapshot_signer")return blocked("PURPOSE_INVALID");
 if(a.algorithm!=="Ed25519"||a.status!=="active"||p.status!=="active"||!SOURCES.includes(p.source))return blocked("PIN_POLICY_INVALID");
 if(["tenantId","eventId","consumer"].some(k=>scope[k]!==a[k]||scope[k]!==p[k])||a.issuer!==p.issuer||a.anchorId!==p.anchorId||a.keyId!==p.anchorKeyId)return blocked("SCOPE_OR_ANCHOR_BINDING_INVALID");
 if(a.fingerprint!==expectedAnchor||p.anchorFingerprint!==expectedAnchor)return blocked("EXPECTED_ANCHOR_PIN_INVALID");
 if(a.issuedAtMs>nowMs+30000||a.expiresAtMs<=nowMs||a.expiresAtMs<=a.issuedAtMs||a.expiresAtMs-a.issuedAtMs>30*24*60*60*1000||a.observedAtMs>nowMs+30000||a.observedAtMs<a.issuedAtMs||a.snapshotExpiresAtMs<=nowMs||a.snapshotExpiresAtMs<=a.observedAtMs||a.snapshotExpiresAtMs-a.observedAtMs>120000||a.snapshotExpiresAtMs>a.expiresAtMs)return blocked("ANCHOR_FRESHNESS_INVALID");
 if(p.approvedAtMs>nowMs+30000||p.approvedAtMs>p.observedAtMs||p.expiresAtMs<=nowMs||p.expiresAtMs<=p.approvedAtMs||p.expiresAtMs-p.approvedAtMs>30*24*60*60*1000||p.observedAtMs>nowMs+30000||p.observedAtMs<p.approvedAtMs||p.snapshotExpiresAtMs<=nowMs||p.snapshotExpiresAtMs<=p.observedAtMs||p.snapshotExpiresAtMs-p.observedAtMs>120000||p.snapshotExpiresAtMs>p.expiresAtMs)return blocked("PIN_FRESHNESS_INVALID");
 try{if(!globalThis.crypto?.subtle||!globalThis.TextEncoder)return blocked("CRYPTO_UNAVAILABLE");const key=decode(a.publicKeyBase64Url);if(!key||key.length!==32)return blocked("ANCHOR_KEY_ENCODING_INVALID");if(await sha256(key)!==a.fingerprint)return blocked("ANCHOR_KEY_FINGERPRINT_MISMATCH");if(await sha256(new TextEncoder().encode(canonicalPin(p)))!==p.policyFingerprint)return blocked("PIN_FINGERPRINT_MISMATCH")}catch{return blocked("FINGERPRINT_COMPUTATION_FAILED")}
 if(p.policyFingerprint!==expectedPin)return blocked("EXPECTED_PIN_FINGERPRINT_INVALID");
 return {outcome:"trust_anchor_pin_provenance_candidate",pinSnapshotFingerprintConsistent:true,anchorPublicKeyFingerprintConsistent:true,expectedAnchorPinMatched:true,scopeBound:true,sourceCandidateAllowlisted:true,trustAnchorProvenanceVerified:false,rootTrustVerified:false,authorityVerified:false,keyTrustVerified:false,revocationVerified:false,sourceAuthorized:false,mutationPerformed:false,dispatchAttempted:false,executionAllowed:false};
}
export async function creatorDataRightsOutboxTrustAnchorPinProvenancePreflight(input){try{return await evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
