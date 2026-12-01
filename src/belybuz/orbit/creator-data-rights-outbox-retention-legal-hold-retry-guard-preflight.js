/** Retention/legal-hold retry guard candidate; no retention lookup or retry occurs. */
const INPUT=["scope","record","retention","nowMs"],SCOPE=["tenantId","eventId","consumer","purpose"],RECORD=["status","payloadFingerprint","createdAtMs","lastFailedAtMs","attempt","maxAttempts"],RET=["policyVersion","retentionUntilMs","legalHold","holdReference","retryRequested","disposition","reviewedAtMs"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;const HASH=/^[a-f0-9]{64}$/;const blocked=code=>({outcome:"blocked",code,retentionVerified:false,legalHoldVerified:false,retryEligible:false,retryScheduled:false,mutationPerformed:false,dispatchAttempted:false,executionAllowed:false});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v),tm=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(x){if(!exact(x,INPUT))return blocked("INPUT_SHAPE");const {scope:s,record:r,retention:p,nowMs}=x;if(!exact(s,SCOPE)||!exact(r,RECORD)||!exact(p,RET))return blocked("SHAPE_INVALID");
 if(![s.tenantId,s.eventId,s.consumer,s.purpose,p.policyVersion,p.holdReference].every(id)||!tm(nowMs)||!tm(r.createdAtMs)||!tm(r.lastFailedAtMs)||!tm(r.attempt)||!tm(r.maxAttempts)||!tm(p.retentionUntilMs)||!tm(p.reviewedAtMs)||!HASH.test(r.payloadFingerprint)||typeof p.legalHold!=="boolean"||typeof p.retryRequested!=="boolean")return blocked("VALUE_INVALID");
 if(s.purpose!=="creator_data_rights_outbox_retention_legal_hold_retry_guard_preflight")return blocked("PURPOSE_INVALID");
 if(r.status!=="dead_letter_candidate"||r.lastFailedAtMs<r.createdAtMs||r.lastFailedAtMs>nowMs||p.reviewedAtMs>nowMs+30000)return blocked("RECORD_TIME_INVALID");
 if(p.legalHold===true)return blocked("LEGAL_HOLD_ACTIVE");
 if(p.retentionUntilMs<=nowMs)return blocked("RETENTION_EXPIRED");
 if(r.attempt<1||r.maxAttempts<1||r.attempt<r.maxAttempts||r.attempt>100||r.maxAttempts>100)return blocked("RETRY_NOT_EXHAUSTED");
 if(p.retryRequested!==true||p.disposition!=="eligible_for_manual_retry_review")return blocked("DISPOSITION_NOT_ELIGIBLE");
 return {outcome:"retention_retry_guard_candidate",recordFingerprintBoundByShape:true,retentionPolicyPresent:true,retentionVerified:false,legalHoldVerified:false,reviewedAtValidated:true,legalHoldFalseClaimAccepted:true,retryEligible:true,retryScheduled:false,mutationPerformed:false,dispatchAttempted:false,executionAllowed:false};
}
export function creatorDataRightsOutboxRetentionLegalHoldRetryGuardPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
