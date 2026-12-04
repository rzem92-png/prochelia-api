/** Retry review state transition preflight. It never advances durable state. */
const INPUT=["scope","transition","nowMs"],SCOPE=["tenantId","eventId","consumer","purpose"],T=["requestId","from","to","actorId","actorRole","transitionAtMs","transitionFingerprint"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/,HASH=/^[a-f0-9]{64}$/,allowed={"requested":["pending_review"],"pending_review":["approved","rejected","expired"],"approved":["queued_for_manual_retry_review"],"queued_for_manual_retry_review":["cancelled","expired"],"rejected":[],"cancelled":[],"expired":[]},blocked=code=>({outcome:"blocked",code,transitionCandidate:false,stateAdvanced:false,mutationPerformed:false,retryScheduled:false,dispatchAttempted:false,executionAllowed:false});
function snap(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return null;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return null;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return null;const o=Object.create(null);for(const k of keys){const d=Object.getOwnPropertyDescriptor(v,k);if(!d||!Object.hasOwn(d,"value")||!d.enumerable)return null;o[k]=d.value}return o}catch{return null}}
const id=v=>typeof v==="string"&&ID.test(v),tm=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(input){const x=snap(input,INPUT);if(!x)return blocked("INPUT_SHAPE");const s=snap(x.scope,SCOPE),t=snap(x.transition,T),now=x.nowMs;if(!s||!t)return blocked("SHAPE_INVALID");
 if(![s.tenantId,s.eventId,s.consumer,s.purpose,t.requestId,t.actorId,t.actorRole].every(id)||!tm(now)||!tm(t.transitionAtMs)||typeof t.transitionFingerprint!=="string"||!HASH.test(t.transitionFingerprint))return blocked("VALUE_INVALID");
 if(s.purpose!=="creator_data_rights_outbox_manual_retry_state_transition_preflight")return blocked("PURPOSE_INVALID");
 if(t.transitionAtMs>now+30000||now-t.transitionAtMs>300000)return blocked("TRANSITION_TIME_INVALID");
 if(!Object.hasOwn(allowed,t.from)||!allowed[t.from].includes(t.to))return blocked("TRANSITION_NOT_ALLOWED");
 if(t.actorRole!=="rights_reviewer"&&t.actorRole!=="rights_supervisor"&&t.actorRole!=="compliance_officer")return blocked("ACTOR_ROLE_INVALID");
 if(t.to==="queued_for_manual_retry_review"&&t.actorRole!=="rights_supervisor"&&t.actorRole!=="compliance_officer")return blocked("QUEUE_ROLE_REQUIRED");
 if(t.from==="approved"&&t.to==="queued_for_manual_retry_review"&&t.actorRole==="rights_reviewer")return blocked("SEPARATION_OF_DUTIES_REQUIRED");
 return {outcome:"retry_state_transition_candidate",requestBound:true,transitionAllowed:true,transitionCandidate:true,stateAdvanced:false,actorAuthenticated:false,mutationPerformed:false,retryScheduled:false,dispatchAttempted:false,executionAllowed:false};
}
export function creatorDataRightsOutboxManualRetryStateTransitionPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
