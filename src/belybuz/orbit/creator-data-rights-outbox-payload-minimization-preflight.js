/** BELYBUZ outbox payload minimization preflight. Pure; never returns payload content. */
const INPUT=["scope","payload","nowMs"];
const SCOPE=["tenantId","eventId","consumer","purpose"];
const PAYLOAD=["schemaVersion","tenantId","eventId","consumer","resourceType","resourceId","action","occurredAtMs","correlationId","requestFingerprint"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/; const HASH=/^[a-f0-9]{64}$/;
const blocked=code=>({outcome:"blocked",code,payloadReturned:false,mutationPerformed:false,dispatchAttempted:false,executionAllowed:false});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v); const time=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(x){if(!exact(x,INPUT))return blocked("INPUT_SHAPE");const {scope:s,payload:p,nowMs}=x;if(!exact(s,SCOPE)||!exact(p,PAYLOAD))return blocked("SHAPE_INVALID");
 if(![s.tenantId,s.eventId,s.consumer,s.purpose,p.tenantId,p.eventId,p.consumer,p.resourceType,p.resourceId,p.action,p.correlationId].every(id)||!HASH.test(p.requestFingerprint)||p.schemaVersion!==1||!time(p.occurredAtMs)||!time(nowMs))return blocked("VALUE_INVALID");
 if(s.purpose!=="creator_data_rights_outbox_payload_minimization_preflight")return blocked("PURPOSE_INVALID");
 if(["tenantId","eventId","consumer"].some(k=>s[k]!==p[k]))return blocked("SCOPE_BINDING_INVALID");
 if(p.occurredAtMs>nowMs)return blocked("FUTURE_EVENT");
 return {outcome:"minimized_payload_candidate",schemaVersion:1,tenantBound:true,eventBound:true,consumerBound:true,resourceReferenceOnly:true,requestFingerprintPresent:true,payloadContentReturned:false,freeTextAllowed:false,personalDataFieldsAllowed:false,payloadAuthenticationVerified:false,sourceAuthenticityVerified:false,mutationPerformed:false,dispatchAttempted:false,executionAllowed:false};
}
export function creatorDataRightsOutboxPayloadMinimizationPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
