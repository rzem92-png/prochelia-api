import {canonicalJson} from "./canonical-json-preflight.js";
/** Outbox key-rotation overlap candidate; no issuer/key authority is established. */
const INPUT=["scope","rotationSnapshot","expectedRotationFingerprint","nowMs"];
const SCOPE=["tenantId","eventId","consumer","purpose"];
const ROTATION=["schemaVersion","issuer","tenantId","eventId","consumer","purpose","rotationId","policyFingerprint","status","overlapStartMs","overlapEndMs","retireAtMs","observedAtMs","snapshotExpiresAtMs","currentKey","previousKey","rotationFingerprint"];
const KEY=["keyId","keyFingerprint","status","validFromMs","expiresAtMs"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const tm=v=>Number.isSafeInteger(v)&&v>=0;
const blocked=code=>({outcome:"blocked",code,rotationCandidate:false,overlapWindowValid:false,currentKeyCandidate:false,previousKeyCandidate:false,rotationFingerprintConsistent:false,overlapBinding:null,issuerAuthorized:false,keyTrustVerified:false,revocationVerified:false,mutationPerformed:false,dispatchAttempted:false,executionAllowed:false});
function snapshotExact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return null;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return null;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return null;const out=Object.create(null);for(const k of keys){const d=Object.getOwnPropertyDescriptor(v,k);if(!d||!Object.hasOwn(d,"value")||!d.enumerable)return null;out[k]=d.value}return out}catch{return null}}
const id=v=>typeof v==="string"&&ID.test(v),hash=v=>typeof v==="string"&&HASH.test(v);
function canonical(r,c,p){return canonicalJson({schemaVersion:r.schemaVersion,issuer:r.issuer,tenantId:r.tenantId,eventId:r.eventId,consumer:r.consumer,purpose:r.purpose,rotationId:r.rotationId,policyFingerprint:r.policyFingerprint,status:r.status,overlapStartMs:r.overlapStartMs,overlapEndMs:r.overlapEndMs,retireAtMs:r.retireAtMs,observedAtMs:r.observedAtMs,snapshotExpiresAtMs:r.snapshotExpiresAtMs,currentKey:{keyId:c.keyId,keyFingerprint:c.keyFingerprint,status:c.status,validFromMs:c.validFromMs,expiresAtMs:c.expiresAtMs},previousKey:{keyId:p.keyId,keyFingerprint:p.keyFingerprint,status:p.status,validFromMs:p.validFromMs,expiresAtMs:p.expiresAtMs}})}
function overlapBinding(r,c,p){return {schemaVersion:r.schemaVersion,issuer:r.issuer,tenantId:r.tenantId,eventId:r.eventId,consumer:r.consumer,purpose:r.purpose,rotationId:r.rotationId,policyFingerprint:r.policyFingerprint,status:r.status,overlapStartMs:r.overlapStartMs,overlapEndMs:r.overlapEndMs,retireAtMs:r.retireAtMs,observedAtMs:r.observedAtMs,snapshotExpiresAtMs:r.snapshotExpiresAtMs,rotationFingerprint:r.rotationFingerprint,currentKey:{keyId:c.keyId,keyFingerprint:c.keyFingerprint,status:c.status,validFromMs:c.validFromMs,expiresAtMs:c.expiresAtMs},previousKey:{keyId:p.keyId,keyFingerprint:p.keyFingerprint,status:p.status,validFromMs:p.validFromMs,expiresAtMs:p.expiresAtMs}}}
async function sha256(bytes){const d=await globalThis.crypto.subtle.digest("SHA-256",bytes);return [...new Uint8Array(d)].map(v=>v.toString(16).padStart(2,"0")).join("")}
async function evaluate(input){const x=snapshotExact(input,INPUT);if(!x)return blocked("INPUT_SHAPE");const s=snapshotExact(x.scope,SCOPE),r=snapshotExact(x.rotationSnapshot,ROTATION),c=r&&snapshotExact(r.currentKey,KEY),p=r&&snapshotExact(r.previousKey,KEY);if(!s||!r||!c||!p)return blocked("SHAPE_INVALID");
 if(![s.tenantId,s.eventId,s.consumer,s.purpose,r.issuer,r.tenantId,r.eventId,r.consumer,r.purpose,r.rotationId,c.keyId,p.keyId].every(id)||![r.policyFingerprint,c.keyFingerprint,p.keyFingerprint,x.expectedRotationFingerprint].every(hash)||!tm(x.nowMs)||r.schemaVersion!==1||!HASH.test(r.rotationFingerprint))return blocked("VALUE_INVALID");
 if(s.purpose!=="creator_data_rights_outbox_key_rotation_overlap_preflight"||r.purpose!==s.purpose)return blocked("PURPOSE_INVALID");
 if(["tenantId","eventId","consumer"].some(k=>s[k]!==r[k]))return blocked("SCOPE_BINDING_INVALID");
 if(!["approved","active"].includes(r.status)||c.status!=="active"||p.status!=="active")return blocked("ROTATION_OR_KEY_STATUS_INVALID");
 if(c.keyId===p.keyId||c.keyFingerprint===p.keyFingerprint)return blocked("KEYS_NOT_DISTINCT");
 const now=x.nowMs;
 if(![r.overlapStartMs,r.overlapEndMs,r.retireAtMs,r.observedAtMs,r.snapshotExpiresAtMs,c.validFromMs,c.expiresAtMs,p.validFromMs,p.expiresAtMs].every(tm))return blocked("TIME_INVALID");
 if(r.observedAtMs>now+30000||now-r.observedAtMs>120000||r.snapshotExpiresAtMs<=now||r.snapshotExpiresAtMs<r.observedAtMs||r.snapshotExpiresAtMs-r.observedAtMs>120000)return blocked("SNAPSHOT_FRESHNESS_INVALID");
 if(r.overlapStartMs>now||r.overlapEndMs<now||r.overlapEndMs<=r.overlapStartMs||r.overlapEndMs-r.overlapStartMs>604800000||r.retireAtMs<r.overlapEndMs||r.retireAtMs>c.expiresAtMs||p.expiresAtMs<r.overlapEndMs||c.validFromMs>r.overlapStartMs||p.validFromMs>r.overlapStartMs||c.expiresAtMs<=now||p.expiresAtMs<=now)return blocked("ROTATION_WINDOW_INVALID");
 const fp=await sha256(new TextEncoder().encode(canonical(r,c,p)));if(fp!==r.rotationFingerprint||fp!==x.expectedRotationFingerprint)return blocked("ROTATION_FINGERPRINT_INVALID");
 return {outcome:"key_rotation_overlap_candidate",scopeBound:true,rotationFingerprintConsistent:true,overlapWindowValid:true,rotationCandidate:true,currentKeyCandidate:true,previousKeyCandidate:true,overlapBinding:overlapBinding(r,c,p),issuerAuthorized:false,keyTrustVerified:false,revocationVerified:false,mutationPerformed:false,dispatchAttempted:false,executionAllowed:false};
}
export async function creatorDataRightsOutboxKeyRotationOverlapPreflight(input){try{return await evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
