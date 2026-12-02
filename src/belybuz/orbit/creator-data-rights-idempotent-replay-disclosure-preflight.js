/** BELYBUZ CB-007 replay-disclosure preflight. Pure and non-authorizing. */
const INPUT=["scope","identitySnapshot","replayRecord","maxAuthenticationAgeMs","maxRevocationAgeMs","nowMs"];
const SCOPE=["tenantId","requestId","decisionId","purpose"];
const IDENTITY=["tenantId","requestId","decisionId","actorId","authenticationStatus","authorizationVersion","issuedAtMs","expiresAtMs","revocationCheckedAtMs"];
const RECORD=["tenantId","requestId","decisionId","operation","key","fingerprint","resultEventId","resultVersion","createdAtMs","expiresAtMs"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;const HASH=/^[a-f0-9]{64}$/;const OPS=new Set(["append_approval","finalize_decision","fulfilment_receipt","close_decision","record_hold","record_recusal"]);
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);const hash=v=>typeof v==="string"&&HASH.test(v);const time=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(x){if(!exact(x,INPUT))return blocked("INPUT_SHAPE");const {scope:s,identitySnapshot:i,replayRecord:r,maxAuthenticationAgeMs,maxRevocationAgeMs,nowMs}=x;
 if(!exact(s,SCOPE)||!exact(i,IDENTITY)||!exact(r,RECORD))return blocked("SHAPE_INVALID");
 if(![s.tenantId,s.requestId,s.decisionId,i.tenantId,i.requestId,i.decisionId,i.actorId,r.tenantId,r.requestId,r.decisionId,r.operation,r.key,r.resultEventId].every(id)||!hash(r.fingerprint)||!Number.isSafeInteger(r.resultVersion)||r.resultVersion<0||![s.tenantId,s.requestId,s.decisionId].every(id)||![i.authorizationVersion].every(id)||![i.issuedAtMs,i.expiresAtMs,i.revocationCheckedAtMs,r.createdAtMs,r.expiresAtMs,maxAuthenticationAgeMs,maxRevocationAgeMs,nowMs].every(time)||maxAuthenticationAgeMs<1||maxAuthenticationAgeMs>300000||maxRevocationAgeMs<1||maxRevocationAgeMs>300000)return blocked("VALUE_INVALID");
 if(s.purpose!=="creator_data_rights_idempotent_replay_disclosure_preflight"||!OPS.has(r.operation))return blocked("PURPOSE_OR_OPERATION_INVALID");
 if(i.authenticationStatus!=="authenticated"||i.expiresAtMs<=nowMs||i.issuedAtMs>nowMs||i.revocationCheckedAtMs>nowMs||i.revocationCheckedAtMs<i.issuedAtMs||nowMs-i.issuedAtMs>maxAuthenticationAgeMs||nowMs-i.revocationCheckedAtMs>maxRevocationAgeMs)return blocked("IDENTITY_SNAPSHOT_STALE_OR_INVALID");
 if(i.tenantId!==s.tenantId||i.requestId!==s.requestId||i.decisionId!==s.decisionId||r.tenantId!==s.tenantId||r.requestId!==s.requestId||r.decisionId!==s.decisionId)return blocked("SCOPE_BINDING_INVALID");
 if(r.createdAtMs>nowMs||r.expiresAtMs<=nowMs||r.expiresAtMs<=r.createdAtMs)return blocked("REPLAY_RECORD_TIME_INVALID");
 return {outcome:"replay_disclosure_preflight_valid",preflightValid:true,scopeBound:true,identitySnapshotShapeValid:true,identitySnapshotLiveByProvidedClock:true,identitySnapshotAuthenticityVerified:false,authorizationVerified:false,revocationVerified:false,recordIntegrityVerified:false,requestFingerprintRechecked:false,decisionCurrentnessVerified:false,disclosureAllowed:false,resultEventId:r.resultEventId,resultVersion:r.resultVersion,recordLookupPerformed:false,replayPerformed:false,mutationPerformed:false,eventAppended:false,outboxWritten:false,sideEffectPerformed:false,executionAllowed:false};
}
export function creatorDataRightsIdempotentReplayDisclosurePreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
