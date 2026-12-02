/** BELYBUZ CB-007 atomic append plan preflight; descriptive only, never executes. */
const INPUT=["current","plan","scope","nowMs"];
const CURRENT=["tenantId","decisionId","requestId","version","sequence","eventHash","updatedAtMs"];
const PLAN=["transactionId","tenantId","decisionId","requestId","expectedVersion","nextVersion","expectedSequence","nextSequence","previousEventHash","eventHash","eventId","idempotencyKey","requestFingerprint","outboxConsumer","outboxPayloadFingerprint","createdAtMs","steps"];
const SCOPE=["tenantId","decisionId","requestId","purpose"];
const STEP=["operation","transactionId","tenantId","decisionId","requestId","expectedVersion","nextVersion","expectedSequence","nextSequence","idempotencyKey","requestFingerprint","outboxConsumer","outboxPayloadFingerprint"];
const ORDER=["compare_and_swap_decision_version","append_decision_event","update_proposal_state_version","insert_idempotency_record","insert_outbox_intent"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
function dense(a,n){try{if(!Array.isArray(a)||Object.getPrototypeOf(a)!==Array.prototype||a.length!==n)return false;const own=Reflect.ownKeys(a);if(own.length!==n+1||!own.includes("length"))return false;for(let i=0;i<n;i++){if(!own.includes(String(i)))return false;const d=Object.getOwnPropertyDescriptor(a,String(i));if(!d||!Object.hasOwn(d,"value")||!d.enumerable||!d.value||typeof d.value!=="object")return false}return true}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);
const hash=v=>typeof v==="string"&&HASH.test(v);
const int=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {current:c,plan:p,scope:s,nowMs}=x;
 if(!exact(c,CURRENT)||!exact(p,PLAN)||!exact(s,SCOPE))return blocked("SHAPE_INVALID");
 if(![c.tenantId,c.decisionId,c.requestId,c.eventHash,p.transactionId,p.tenantId,p.decisionId,p.requestId,p.eventId,p.idempotencyKey,p.outboxConsumer,s.tenantId,s.decisionId,s.requestId].every(id)||![p.previousEventHash,p.eventHash,p.requestFingerprint,p.outboxPayloadFingerprint,c.eventHash].every(hash)||![c.version,c.sequence,p.expectedVersion,p.nextVersion,p.expectedSequence,p.nextSequence,c.updatedAtMs,p.createdAtMs,nowMs].every(int))return blocked("IDENTIFIER_HASH_OR_TIME_INVALID");
 if(!dense(p.steps,ORDER.length))return blocked("STEP_ARRAY_INVALID");
 if(!ORDER.every((op,i)=>p.steps[i].operation===op))return blocked("OPERATION_ORDER_INVALID");
 if(p.tenantId!==c.tenantId||p.decisionId!==c.decisionId||p.requestId!==c.requestId||s.tenantId!==c.tenantId||s.decisionId!==c.decisionId||s.requestId!==c.requestId||s.purpose!=="creator_data_rights_ledger_atomic_append_plan_preflight")return blocked("SCOPE_BINDING_INVALID");
 if(p.expectedVersion!==c.version||p.nextVersion!==c.version+1||!Number.isSafeInteger(c.version+1)||p.expectedSequence!==c.sequence||p.nextSequence!==c.sequence+1||!Number.isSafeInteger(c.sequence+1))return blocked("VERSION_OR_SEQUENCE_PLAN_INVALID");
 if(p.previousEventHash!==c.eventHash||p.eventHash===c.eventHash||p.eventHash===p.previousEventHash)return blocked("CHAIN_LINK_INVALID");
 if(p.createdAtMs<c.updatedAtMs||p.createdAtMs>nowMs)return blocked("CHRONOLOGY_INVALID");
 for(const step of p.steps){
  if(!exact(step,STEP))return blocked("STEP_SHAPE_INVALID");
  if(![step.operation,step.transactionId,step.tenantId,step.decisionId,step.requestId,step.idempotencyKey,step.outboxConsumer].every(id)||!hash(step.requestFingerprint)||!hash(step.outboxPayloadFingerprint)||![step.expectedVersion,step.nextVersion,step.expectedSequence,step.nextSequence].every(int))return blocked("STEP_VALUE_INVALID");
  if(step.transactionId!==p.transactionId||step.tenantId!==p.tenantId||step.decisionId!==p.decisionId||step.requestId!==p.requestId||step.expectedVersion!==p.expectedVersion||step.nextVersion!==p.nextVersion||step.expectedSequence!==p.expectedSequence||step.nextSequence!==p.nextSequence||step.idempotencyKey!==p.idempotencyKey||step.requestFingerprint!==p.requestFingerprint||step.outboxConsumer!==p.outboxConsumer||step.outboxPayloadFingerprint!==p.outboxPayloadFingerprint)return blocked("STEP_BINDING_INVALID");
 }
 return {outcome:"atomic_append_plan_candidate",preflightValid:true,operationOrderChecked:true,operationSetComplete:true,transactionIdConsistent:true,scopeBound:true,versionTransitionChecked:true,sequenceTransitionChecked:true,previousHashLinked:true,chronologyChecked:true,requestFingerprintBound:true,outboxIntentPresent:true,transactionalAtomicityVerified:false,storageConstraintVerified:false,authorityVerified:false,liveRevocationChecked:false,legalHoldChecked:false,casPerformed:false,eventAppended:false,proposalUpdated:false,idempotencyStored:false,outboxWritten:false,transactionExecuted:false,sideEffectPerformed:false,executionAllowed:false};
}
export function creatorDataRightsLedgerAtomicAppendPlanPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
