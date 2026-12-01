/** Revocation snapshot canonical fingerprint preflight. Digest consistency only; authority unverified. */
const INPUT=["scope","snapshot","expectedFingerprint","expectedKeyFingerprint","nowMs"],SCOPE=["tenantId","eventId","consumer","purpose"],SNAP=["issuer","keyId","tenantId","eventId","consumer","keyFingerprint","status","checkedAtMs","expiresAtMs","policyVersion","revocationFingerprint"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/,HASH=/^[a-f0-9]{64}$/,tm=v=>Number.isSafeInteger(v)&&v>=0;
const blocked=code=>({outcome:"blocked",code,revocationFingerprintConsistent:false,keyFingerprintBound:false,revocationVerified:false,authorityVerified:false,mutationPerformed:false,retryPermitted:false,dispatchAttempted:false,executionAllowed:false});
/** Copy exact own data descriptors; never invoke untrusted getters. */
function snapshotExact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return null;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return null;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return null;const out=Object.create(null);for(const k of keys){const d=Object.getOwnPropertyDescriptor(v,k);if(!d||!Object.hasOwn(d,"value")||!d.enumerable)return null;out[k]=d.value}return out}catch{return null}}
const id=v=>typeof v==="string"&&ID.test(v),hash=v=>typeof v==="string"&&HASH.test(v);
function canonical(r){return JSON.stringify({issuer:r.issuer,keyId:r.keyId,tenantId:r.tenantId,eventId:r.eventId,consumer:r.consumer,keyFingerprint:r.keyFingerprint,status:r.status,checkedAtMs:r.checkedAtMs,expiresAtMs:r.expiresAtMs,policyVersion:r.policyVersion})}
async function evaluate(input){const x=snapshotExact(input,INPUT);if(!x)return blocked("INPUT_SHAPE");const s=snapshotExact(x.scope,SCOPE),r=snapshotExact(x.snapshot,SNAP);if(!s||!r)return blocked("SHAPE_INVALID");
 if(![s.tenantId,s.eventId,s.consumer,s.purpose,r.issuer,r.keyId,r.tenantId,r.eventId,r.consumer,r.policyVersion].every(id)||![r.keyFingerprint,r.revocationFingerprint,x.expectedFingerprint,x.expectedKeyFingerprint].every(hash)||!tm(x.nowMs)||![r.checkedAtMs,r.expiresAtMs].every(tm))return blocked("VALUE_INVALID");
 if(s.purpose!=="creator_data_rights_outbox_revocation_snapshot_canonical_fingerprint_preflight")return blocked("PURPOSE_INVALID");
 if(["tenantId","eventId","consumer"].some(v=>s[v]!==r[v]))return blocked("SCOPE_BINDING_INVALID");
 if(r.keyFingerprint!==x.expectedKeyFingerprint)return blocked("KEY_FINGERPRINT_BINDING_INVALID");
 if(!["not_revoked","revoked","unknown"].includes(r.status))return blocked("STATUS_INVALID");
 if(r.checkedAtMs>x.nowMs||r.expiresAtMs<=x.nowMs||r.expiresAtMs<=r.checkedAtMs||r.expiresAtMs-r.checkedAtMs>120000)return blocked("FRESHNESS_INVALID");
 if(r.revocationFingerprint!==x.expectedFingerprint)return blocked("EXPECTED_FINGERPRINT_BINDING_INVALID");
 try{if(!globalThis.crypto?.subtle||!globalThis.TextEncoder)return blocked("CRYPTO_UNAVAILABLE");const digest=await globalThis.crypto.subtle.digest("SHA-256",new TextEncoder().encode(canonical(r)));const actual=[...new Uint8Array(digest)].map(v=>v.toString(16).padStart(2,"0")).join("");if(actual!==r.revocationFingerprint)return blocked("FINGERPRINT_MISMATCH")}catch{return blocked("FINGERPRINT_COMPUTATION_FAILED")}
 if(r.status==="unknown")return blocked("REVOCATION_UNKNOWN");if(r.status==="revoked")return blocked("KEY_REVOKED");
 return {outcome:"revocation_snapshot_fingerprint_candidate",revocationFingerprintConsistent:true,keyFingerprintBound:true,revocationVerified:false,authorityVerified:false,statusCandidate:r.status,scopeBound:true,mutationPerformed:false,retryPermitted:false,dispatchAttempted:false,executionAllowed:false};
}
export async function creatorDataRightsOutboxRevocationSnapshotCanonicalFingerprintPreflight(input){try{return await evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
