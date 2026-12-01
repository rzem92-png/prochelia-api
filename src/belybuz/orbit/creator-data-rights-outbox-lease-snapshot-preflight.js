/** BELYBUZ lease snapshot preflight. Pure, fail-closed, never authorizes delivery. */
const INPUT=["scope","leaseSnapshot","nowMs"];
const SCOPE=["tenantId","eventId","consumer","purpose"];
const LEASE=["tenantId","eventId","consumer","leaseId","ownerId","outboxFingerprint","status","acquiredAtMs","heartbeatAtMs","expiresAtMs","revokedAtMs"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/; const HASH=/^[a-f0-9]{64}$/;
const time=v=>Number.isSafeInteger(v)&&v>=0;
const blocked=code=>({outcome:"blocked",code,leaseVerified:false,deliveryAllowed:false,executionAllowed:false});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
function evaluate(x){if(!exact(x,INPUT))return blocked("INPUT_SHAPE");const{s,leaseSnapshot:l,nowMs}=x;const s=x.scope;
 if(!exact(s,SCOPE)||!exact(l,LEASE))return blocked("SHAPE_INVALID");
 if(![s.tenantId,s.eventId,s.consumer,s.purpose,l.tenantId,l.eventId,l.consumer,l.leaseId,l.ownerId].every(v=>typeof v==="string"&&ID.test(v))||!HASH.test(l.outboxFingerprint)||![l.acquiredAtMs,l.heartbeatAtMs,l.expiresAtMs,nowMs].every(time)||!(l.revokedAtMs===null||time(l.revokedAtMs)))return blocked("VALUE_INVALID");
 if(s.purpose!=="creator_data_rights_outbox_lease_snapshot_preflight")return blocked("PURPOSE_INVALID");
 if([s.tenantId,s.eventId,s.consumer].some(k=>s[k]!==l[k]))return blocked("SCOPE_BINDING_INVALID");
 if(l.status!=="active")return blocked("LEASE_STATUS_INVALID");
 if(l.acquiredAtMs>l.heartbeatAtMs||l.heartbeatAtMs>nowMs||l.expiresAtMs<=l.acquiredAtMs)return blocked("LEASE_TIME_INVALID");
 if(l.revokedAtMs!==null)return blocked("LEASE_REVOKED");
 if(nowMs>=l.expiresAtMs)return blocked("LEASE_EXPIRED");
 return {outcome:"lease_snapshot_candidate",leaseCandidate:true,leaseSnapshotVerified:false,leaseSourceAuthenticated:false,leaseUniquenessVerified:false,heartbeatFreshnessVerified:false,outboxFingerprintBound:true,deliveryAllowed:false,executionAllowed:false,mutationPerformed:false,externalSideEffectPerformed:false,leaseId:l.leaseId,ownerId:l.ownerId,expiresAtMs:l.expiresAtMs};
}
export function creatorDataRightsOutboxLeaseSnapshotPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
