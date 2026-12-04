/** Dead-letter disposition review gate; no queue mutation or requeue occurs. */
const INPUT=["scope","record","policy","nowMs"],SCOPE=["tenantId","eventId","consumer","purpose"],RECORD=["tenantId","eventId","consumer","status","attempt","maxAttempts","lastFailureCode","firstFailedAtMs","lastFailedAtMs","payloadFingerprint"],POLICY=["policyVersion","disposition","reviewedAtMs","reviewerId","reasonCode"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/,HASH=/^[a-f0-9]{64}$/,FAIL=["transient_failure","rate_limited","delivery_timeout","permanent_failure","invalid_payload","authorization_denied"],REASONS=["retry_exhausted","permanent_failure","payload_invalid","authorization_failure","manual_review"];
const blocked=code=>({outcome:"blocked",code,recordReturned:false,reviewAccepted:false,mutationPerformed:false,requeueAttempted:false,dispatchAttempted:false,executionAllowed:false});
function snap(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return null;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return null;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return null;const o=Object.create(null);for(const k of keys){const d=Object.getOwnPropertyDescriptor(v,k);if(!d||!Object.hasOwn(d,"value")||!d.enumerable)return null;o[k]=d.value}return o}catch{return null}}
const id=v=>typeof v==="string"&&ID.test(v),tm=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(input){const x=snap(input,INPUT);if(!x)return blocked("INPUT_SHAPE");const s=snap(x.scope,SCOPE),r=snap(x.record,RECORD),p=snap(x.policy,POLICY),now=x.nowMs;if(!s||!r||!p)return blocked("SHAPE_INVALID");
 if(![s.tenantId,s.eventId,s.consumer,s.purpose,p.policyVersion,p.reviewerId,r.tenantId,r.eventId,r.consumer].every(id)||!tm(now)||!tm(r.attempt)||!tm(r.maxAttempts)||!tm(r.firstFailedAtMs)||!tm(r.lastFailedAtMs)||!tm(p.reviewedAtMs)||!FAIL.includes(r.lastFailureCode)||!REASONS.includes(p.reasonCode)||typeof r.payloadFingerprint!=="string"||!HASH.test(r.payloadFingerprint))return blocked("VALUE_INVALID");
 if(s.purpose!=="creator_data_rights_outbox_dead_letter_disposition_preflight")return blocked("PURPOSE_INVALID");
 if(["tenantId","eventId","consumer"].some(k=>s[k]!==r[k]))return blocked("SCOPE_BINDING_INVALID");
 if(r.status!=="dead_letter_candidate")return blocked("STATUS_INVALID");
 if(r.attempt<1||r.maxAttempts<1||r.attempt!==r.maxAttempts||r.attempt>100||r.maxAttempts>100)return blocked("ATTEMPT_POLICY_INVALID");
 if(r.firstFailedAtMs>r.lastFailedAtMs||r.lastFailedAtMs>now||p.reviewedAtMs<r.lastFailedAtMs||p.reviewedAtMs>now+30000)return blocked("TIME_INVALID");
 if(p.disposition!=="retain_for_review"&&p.disposition!=="eligible_for_manual_retry_review")return blocked("DISPOSITION_INVALID");
 const nonRetryable=["permanent_failure","invalid_payload","authorization_denied"];
 if(nonRetryable.includes(r.lastFailureCode)&&p.disposition==="eligible_for_manual_retry_review")return blocked("NON_RETRYABLE_FAILURE");
 if(p.disposition==="eligible_for_manual_retry_review"&&p.reasonCode!=="manual_review"&&p.reasonCode!=="retry_exhausted")return blocked("REASON_DISPOSITION_INVALID");
 if(p.disposition==="retain_for_review"){const required=r.lastFailureCode==="authorization_denied"?"authorization_failure":r.lastFailureCode==="invalid_payload"?"payload_invalid":r.lastFailureCode==="permanent_failure"?"permanent_failure":null;if(required&&p.reasonCode!==required)return blocked("RETAIN_REASON_MISMATCH");}
 return {outcome:"dead_letter_disposition_candidate",scopeBound:true,attemptsExhausted:true,failureCodeAllowlisted:true,payloadFingerprintValidated:true,disposition:p.disposition,reviewerPresent:true,recordReturned:false,reviewAccepted:false,mutationPerformed:false,requeueAttempted:false,dispatchAttempted:false,executionAllowed:false};
}
export function creatorDataRightsOutboxDeadLetterDispositionPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
