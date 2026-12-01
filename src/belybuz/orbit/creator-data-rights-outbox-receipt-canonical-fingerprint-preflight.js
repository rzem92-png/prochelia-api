/** Canonical receipt fingerprint preflight. Digest consistency only; no authenticity claim or side effect. */
const INPUT=["scope","receipt","expected","nowMs"],SCOPE=["tenantId","eventId","consumer","purpose"],RECEIPT=["receiptId","transactionId","tenantId","eventId","consumer","planFingerprint","outcome","recordedAtMs","commitMarker","rollbackMarker","issuerId","receiptFingerprint"],EXPECTED=["transactionId","planFingerprint","requestFingerprint","idempotencyFingerprint"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/,HASH=/^[a-f0-9]{64}$/,time=v=>Number.isSafeInteger(v)&&v>=0;
const blocked=code=>({outcome:"blocked",code,fingerprintConsistent:false,receiptAuthenticityVerified:false,storageOutcomeVerified:false,mutationPerformed:false,retryPermitted:false,dispatchAttempted:false,executionAllowed:false});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v),hash=v=>typeof v==="string"&&HASH.test(v);
function canonical(r){return JSON.stringify({receiptId:r.receiptId,transactionId:r.transactionId,tenantId:r.tenantId,eventId:r.eventId,consumer:r.consumer,planFingerprint:r.planFingerprint,outcome:r.outcome,recordedAtMs:r.recordedAtMs,commitMarker:r.commitMarker,rollbackMarker:r.rollbackMarker,issuerId:r.issuerId})}
async function evaluate(x){if(!exact(x,INPUT))return blocked("INPUT_SHAPE");const{scope:s,receipt:r,expected:e,nowMs}=x;if(!exact(s,SCOPE)||!exact(r,RECEIPT)||!exact(e,EXPECTED))return blocked("SHAPE_INVALID");
 if(![s.tenantId,s.eventId,s.consumer,s.purpose,r.receiptId,r.transactionId,r.tenantId,r.eventId,r.consumer,r.issuerId,e.transactionId].every(id)||![r.planFingerprint,e.planFingerprint,e.requestFingerprint,e.idempotencyFingerprint,r.receiptFingerprint].every(hash)||!time(nowMs)||!time(r.recordedAtMs)||![r.commitMarker,r.rollbackMarker].every(v=>typeof v==="boolean"))return blocked("VALUE_INVALID");
 if(s.purpose!=="creator_data_rights_outbox_receipt_canonical_fingerprint_preflight")return blocked("PURPOSE_INVALID");
 if(r.recordedAtMs>nowMs)return blocked("TIME_INVALID");
 if(r.tenantId!==s.tenantId||r.eventId!==s.eventId||r.consumer!==s.consumer||r.transactionId!==e.transactionId||r.planFingerprint!==e.planFingerprint)return blocked("BINDING_INVALID");
 if(r.commitMarker&&r.rollbackMarker)return blocked("CONTRADICTORY_MARKERS");
 if(!["committed","rolled_back","unknown"].includes(r.outcome))return blocked("OUTCOME_INVALID");
 if((r.outcome==="committed"&&(!r.commitMarker||r.rollbackMarker))||(r.outcome==="rolled_back"&&(!r.rollbackMarker||r.commitMarker))||(r.outcome==="unknown"&&(r.commitMarker||r.rollbackMarker)))return blocked("MARKER_OUTCOME_INVALID");
 try{if(!globalThis.crypto?.subtle||!globalThis.TextEncoder)return blocked("CRYPTO_UNAVAILABLE");const bytes=new TextEncoder().encode(canonical(r));const digest=await globalThis.crypto.subtle.digest("SHA-256",bytes);const actual=[...new Uint8Array(digest)].map(v=>v.toString(16).padStart(2,"0")).join("");if(actual!==r.receiptFingerprint)return blocked("FINGERPRINT_MISMATCH")}catch{return blocked("FINGERPRINT_COMPUTATION_FAILED")}
 if(r.outcome==="unknown")return blocked("OUTCOME_AMBIGUOUS");
 return {outcome:"receipt_fingerprint_candidate",fingerprintConsistent:true,receiptAuthenticityVerified:false,storageOutcomeVerified:false,scopeBound:true,transactionBound:true,planFingerprintBound:true,mutationPerformed:false,retryPermitted:false,dispatchAttempted:false,executionAllowed:false};
}
export async function creatorDataRightsOutboxReceiptCanonicalFingerprintPreflight(input){try{return await evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
