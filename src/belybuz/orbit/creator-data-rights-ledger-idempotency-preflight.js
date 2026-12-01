/** BELYBUZ CB-007 idempotency lookup preflight; pure, non-authorizing and non-mutating. */
const INPUT=["scope","operation","key","fingerprint","existingRecord","nowMs"];
const SCOPE=["tenantId","requestId","purpose"];
const RECORD=["recordId","tenantId","requestId","operation","key","fingerprint","resultEventId","resultVersion","createdAtMs","expiresAtMs"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const OPS=new Set(["append_approval","finalize_decision","fulfilment_receipt","close_decision","record_hold","record_recusal"]);
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);
const hash=v=>typeof v==="string"&&HASH.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {scope:s,operation,key,fingerprint,existingRecord:r,nowMs}=x;
 if(!exact(s,SCOPE)||!id(s.tenantId)||!id(s.requestId)||s.purpose!=="creator_data_rights_ledger_idempotency_preflight"||!OPS.has(operation)||!id(key)||!hash(fingerprint)||!time(nowMs))return blocked("REQUEST_SCOPE_OR_INPUT_INVALID");
 if(r===null)return {outcome:"idempotency_record_absent_candidate",preflightValid:true,recordFound:false,tenantBound:true,requestBound:true,operationBound:true,keyBound:true,fingerprintChecked:true,recordLookupPerformed:false,storageVerified:false,authorizationVerified:false,appendAllowed:false,replayPerformed:false,conflictRaised:false,mutationPerformed:false,eventAppended:false,outboxWritten:false,sideEffectPerformed:false,executionAllowed:false};
 if(!exact(r,RECORD))return blocked("RECORD_SHAPE_INVALID");
 if(![r.recordId,r.tenantId,r.requestId,r.operation,r.key,r.resultEventId].every(id)||!hash(r.fingerprint)||!Number.isSafeInteger(r.resultVersion)||r.resultVersion<0||![r.createdAtMs,r.expiresAtMs].every(time))return blocked("RECORD_VALUE_INVALID");
 if(r.tenantId!==s.tenantId||r.requestId!==s.requestId||r.operation!==operation||r.key!==key)return blocked("RECORD_SCOPE_MISMATCH");
 if(r.createdAtMs>nowMs||r.expiresAtMs<=nowMs||r.expiresAtMs<=r.createdAtMs)return blocked("RECORD_EXPIRED_OR_TIME_INVALID");
 if(r.fingerprint!==fingerprint)return {outcome:"idempotency_conflict_candidate",preflightValid:false,recordFound:true,conflictCandidate:true,mutationPerformed:false,eventAppended:false,executionAllowed:false,code:"IDEMPOTENCY_FINGERPRINT_MISMATCH"};
 return {outcome:"idempotency_replay_candidate",preflightValid:true,recordFound:true,sameFingerprint:true,replayCandidate:true,resultEventId:r.resultEventId,resultVersion:r.resultVersion,recordIntegrityVerified:false,storageVerified:false,authorizationVerified:false,replayPerformed:false,mutationPerformed:false,eventAppended:false,outboxWritten:false,sideEffectPerformed:false,executionAllowed:false};
}
export function creatorDataRightsLedgerIdempotencyPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
