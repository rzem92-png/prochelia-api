/** BELYBUZ outbox dispatch eligibility preflight. Pure, non-mutating and non-delivering. */
const INPUT=["scope","outboxRecord","nowMs"];
const SCOPE=["tenantId","eventId","consumer","purpose"];
const REC=["tenantId","eventId","consumer","payloadFingerprint","status","attemptCount","createdAtMs","deliveredAtMs"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;const HASH=/^[a-f0-9]{64}$/;const TIME=v=>Number.isSafeInteger(v)&&v>=0;
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);
function evaluate(x){if(!exact(x,INPUT))return blocked("INPUT_SHAPE");const {scope:s,outboxRecord:r,nowMs}=x;
 if(!exact(s,SCOPE)||!exact(r,REC))return blocked("SHAPE_INVALID");
 if(![s.tenantId,s.eventId,s.consumer,s.purpose,r.tenantId,r.eventId,r.consumer].every(id)||!HASH.test(r.payloadFingerprint)||!Number.isSafeInteger(r.attemptCount)||r.attemptCount<0||![r.createdAtMs,nowMs].every(TIME)||!(r.deliveredAtMs===null||TIME(r.deliveredAtMs)))return blocked("VALUE_INVALID");
 if(s.purpose!=="creator_data_rights_outbox_dispatch_preflight")return blocked("PURPOSE_INVALID");
 if(["tenantId","eventId","consumer"].some(k=>s[k]!==r[k]))return blocked("SCOPE_BINDING_INVALID");
 if(r.createdAtMs>nowMs||r.deliveredAtMs!==null&&r.deliveredAtMs<r.createdAtMs)return blocked("TIME_INVALID");
 if(!["queued","retry","attempting","delivered","dead"].includes(r.status))return blocked("STATUS_INVALID");
 if(r.status==="delivered")return {outcome:"already_delivered",eligible:false,deliveryVerified:false,deliveryAttempted:false,mutationPerformed:false,sideEffectPerformed:false,executionAllowed:false};
 if(r.deliveredAtMs!==null)return blocked("STATUS_TIMESTAMP_CONFLICT");
 if(r.status==="dead")return {outcome:"dead_letter_candidate",eligible:false,manualReviewRequired:true,mutationPerformed:false,deliveryAttempted:false,executionAllowed:false};
 if(r.status==="attempting")return {outcome:"attempt_in_progress_candidate",eligible:false,leaseVerified:false,deliveryAttempted:false,mutationPerformed:false,executionAllowed:false,code:"ATTEMPT_ALREADY_IN_PROGRESS"};
 if(r.attemptCount>=100)return {outcome:"retry_limit_review_candidate",eligible:false,manualReviewRequired:true,deliveryAttempted:false,mutationPerformed:false,executionAllowed:false,code:"RETRY_LIMIT_REVIEW"};
 return {outcome:"dispatch_eligibility_candidate",eligibleCandidate:true,tenantBound:true,eventBound:true,consumerBound:true,payloadFingerprintPresent:true,dispatchEligibilityVerified:false,attemptCount:r.attemptCount,createdAtMs:r.createdAtMs,mutationPerformed:false,deliveryAttempted:false,outboxUpdated:false,externalSideEffectPerformed:false,executionAllowed:false};
}
export function creatorDataRightsOutboxDispatchPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
