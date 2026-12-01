/** BELYBUZ CB-007 decision-ledger append envelope preflight; pure and non-authorizing. */
const INPUT=["current","event","scope","nowMs"];
const CURRENT=["tenantId","decisionId","requestId","sequence","eventHash","updatedAtMs","status","version"];
const EVENT=["eventId","tenantId","decisionId","requestId","sequence","previousEventHash","eventHash","eventType","actorId","scopeFingerprint","policyFingerprint","idempotencyKey","createdAtMs"];
const SCOPE=["tenantId","decisionId","requestId","purpose"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const TYPES=new Set(["proposal_prepared","approval_recorded","quorum_ready","decision_finalized","fulfilment_requested","fulfilment_receipt","expired","held","rejected","closed","recusal_recorded"]);
const STATUSES=new Set(["proposal_prepared","approvals_pending","quorum_ready","decision_finalized","fulfilment_pending","fulfilled","rejected","expired","held","closed"]);
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);
const hash=v=>typeof v==="string"&&HASH.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {current:c,event:e,scope:s,nowMs}=x;
 if(!exact(c,CURRENT)||!exact(e,EVENT)||!exact(s,SCOPE))return blocked("SHAPE_INVALID");
 if(![c.tenantId,c.decisionId,c.requestId,c.eventHash,e.eventId,e.tenantId,e.decisionId,e.requestId,e.actorId,e.idempotencyKey,s.tenantId,s.decisionId,s.requestId].every(id)||![e.previousEventHash,e.eventHash,e.scopeFingerprint,e.policyFingerprint].every(hash)||!Number.isSafeInteger(c.sequence)||c.sequence<0||!Number.isSafeInteger(e.sequence)||e.sequence<1||!Number.isSafeInteger(c.version)||c.version<0||![c.updatedAtMs,e.createdAtMs,nowMs].every(time))return blocked("IDENTITY_SEQUENCE_OR_TIME_INVALID");
 if(!STATUSES.has(c.status)||e.createdAtMs<c.updatedAtMs||e.createdAtMs>nowMs)return blocked("CURRENT_STATE_OR_EVENT_TIME_INVALID");
 if(c.tenantId!==e.tenantId||c.decisionId!==e.decisionId||c.requestId!==e.requestId||s.tenantId!==c.tenantId||s.decisionId!==c.decisionId||s.requestId!==c.requestId||s.purpose!=="creator_data_rights_ledger_append_envelope_preflight")return blocked("SCOPE_BINDING_INVALID");
 if(e.sequence!==c.sequence+1||e.previousEventHash!==c.eventHash)return blocked("CHAIN_LINK_OR_SEQUENCE_INVALID");
 if(!TYPES.has(e.eventType))return blocked("EVENT_TYPE_NOT_ALLOWLISTED");
 if(e.eventId===c.eventHash||e.eventHash===c.eventHash||e.eventHash===e.previousEventHash)return blocked("EVENT_HASH_OR_ID_COLLISION_INVALID");
 return {outcome:"append_envelope_preflight_valid",preflightValid:true,tenantBound:true,decisionBound:true,requestBound:true,sequenceChecked:true,previousHashLinked:true,eventTypeAllowlisted:true,eventChronologyChecked:true,eventHashVerified:false,actorAuthenticated:false,authorityVerified:false,uniquenessChecked:false,persistencePerformed:false,atomicityVerified:false,eventAppended:false,idempotencyStored:false,outboxWritten:false,sideEffectPerformed:false,decisionFinalized:false,fulfilmentAuthorized:false,paymentAuthorized:false,executionAllowed:false};
}
export function creatorDataRightsLedgerAppendEnvelopePreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
