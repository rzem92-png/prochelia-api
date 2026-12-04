/** Retry timing-policy preflight; never schedules or dispatches. */
const INPUT=["scope","plan","nowMs"],SCOPE=["tenantId","eventId","consumer","purpose"],PLAN=["policyVersion","tenantId","eventId","consumer","attempt","previousAttempt","notBeforeMs","deadlineMs","reasonCode"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;const REASONS=["transient_failure","rate_limited","delivery_timeout"];
const blocked=code=>({outcome:"blocked",code,scheduleCreated:false,mutationPerformed:false,dispatchAttempted:false,executionAllowed:false});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v),tm=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(x){if(!exact(x,INPUT))return blocked("INPUT_SHAPE");const {scope:s,plan:p,nowMs}=x;if(!exact(s,SCOPE)||!exact(p,PLAN))return blocked("SHAPE_INVALID");
 if(![s.tenantId,s.eventId,s.consumer,s.purpose,p.policyVersion,p.tenantId,p.eventId,p.consumer].every(id)||!tm(nowMs)||!tm(p.attempt)||!tm(p.previousAttempt)||!tm(p.notBeforeMs)||!tm(p.deadlineMs)||!REASONS.includes(p.reasonCode))return blocked("VALUE_INVALID");
 if(s.purpose!=="creator_data_rights_outbox_retry_backoff_preflight")return blocked("PURPOSE_INVALID");
 if(["tenantId","eventId","consumer"].some(k=>s[k]!==p[k]))return blocked("SCOPE_BINDING_INVALID");
 if(p.attempt<1||p.attempt>8||p.previousAttempt!==p.attempt-1)return blocked("ATTEMPT_INVALID");
 const base=30000*Math.pow(2,p.attempt-1),cap=3600000,expected=Math.min(base,cap),lower=Math.max(0,Math.floor(expected*.75)),upper=Math.min(cap,Math.ceil(expected*1.25));
 if(p.notBeforeMs<nowMs+lower||p.notBeforeMs>nowMs+upper)return blocked("BACKOFF_WINDOW_INVALID");
 if(p.deadlineMs<=p.notBeforeMs||p.deadlineMs-nowMs>86400000)return blocked("DEADLINE_INVALID");
 return {outcome:"retry_timing_candidate",policyVersion:p.policyVersion,scopeBound:true,attemptBound:true,backoffWindowValidated:true,deadlineValidated:true,reasonCodeAllowlisted:true,scheduleCreated:false,policyExecutionPerformed:false,mutationPerformed:false,dispatchAttempted:false,executionAllowed:false};
}
export function creatorDataRightsOutboxRetryBackoffPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
