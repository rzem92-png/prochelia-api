/** Dead-letter disposition review gate; no queue mutation or requeue occurs. */
const INPUT=["scope","record","policy","nowMs"],SCOPE=["tenantId","eventId","consumer","purpose"],RECORD=["tenantId","eventId","consumer","status","attempt","maxAttempts","lastFailureCode","firstFailedAtMs","lastFailedAtMs","payloadFingerprint"],POLICY=["policyVersion","disposition","reviewedAtMs","reviewerId","reasonCode"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;const HASH=/^[a-f0-9]{64}$/;const FAIL=["transient_failure","rate_limited","delivery_timeout","permanent_failure","invalid_payload","authorization_denied"];const REASONS=["retry_exhausted","permanent_failure","payload_invalid","authorization_failure","manual_review"];
const blocked=code=>({outcome:"blocked",code,recordReturned:false,reviewAccepted:false,mutationPerformed:false,requeueAttempted:false,dispatchAttempted:false,executionAllowed:false});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v),tm=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(x){if(!exact(x,INPUT))return blocked("INPUT_SHAPE");const {scope:s,record:r,policy:p,nowMs}=x;if(!exact(s,SCOPE)||!exact(r,RECORD)||!exact(p,POLICY))return blocked("SHAPE_INVALID");
 if(![s.tenantId,s.eventId,s.consumer,s.purpose,p.policyVersion,p.reviewerId,r.tenantId,r.eventId,r.consumer].every(id)||!tm(nowMs)||!tm(r.attempt)||!tm(r.maxAttempts)||!tm(r.firstFailedAtMs)||!tm(r.lastFailedAtMs)||!tm(p.reviewedAtMs)||!FAIL.includes(r.lastFailureCode)||!REASONS.includes(p.reasonCode)||!HASH.test(r.payloadFingerprint))return blocked("VALUE_INVALID");
 if(s.purpose!=="creator_data_rights_outbox_dead_letter_disposition_preflight")return blocked("PURPOSE_INVALID");\n if(["tenantId","eventId","consumer"].some(k=>s[k]!==r[k]))return blocked("SCOPE_BINDING_INVALID");
 if(r.status!=="dead_letter_candidate")return blocked("STATUS_INVALID");
 if(r.attempt<1||r.maxAttempts<1||r.attempt<r.maxAttempts||r.attempt>100||r.maxAttempts>100)return blocked("ATTEMPT_POLICY_INVALID");
 if(r.lastFailedAtMs<r.firstFailedAtMs||r.lastFailedAtMs>nowMs||p.reviewedAtMs>nowMs+30000)return blocked("TIME_INVALID");
 if(p.disposition!=="retain_for_review"&&p.disposition!=="eligible_for_manual_retry_review")return blocked("DISPOSITION_INVALID");
 if(p.disposition==="eligible_for_manual_retry_review"&&p.reasonCode!=="manual_review"&&p.reasonCode!=="retry_exhausted")return blocked("REASON_DISPOSITION_INVALID");
 if(p.disposition==="retain_for_review"&&p.reasonCode==="authorization_failure")return blocked("AUTH_FAILURE_REQUIRES_RETAIN");
 return {outcome:"dead_letter_disposition_candidate",scopeBound:true,attemptsExhausted:true,failureCodeAllowlisted:true,payloadFingerprintValidated:true,disposition:p.disposition,reviewerPresent:true,recordReturned:false,reviewAccepted:false,mutationPerformed:false,requeueAttempted:false,dispatchAttempted:false,executionAllowed:false};
}
export function creatorDataRightsOutboxDeadLetterDispositionPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
