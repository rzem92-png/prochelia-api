/**
 * Pure creator-delivery lifecycle guard. No storage, contract, payment or side effects.
 * Integration must persist event+deal atomically with CAS and re-verify auth/tenant scope.
 */
const INPUT=["deal","scope","actor","action","payload","expectedVersion","nowMs"];
const DEAL=["dealId","offerId","tenantId","creatorId","requesterId","status","version","revisionCount","deadlineMs","termsFingerprint","acceptedSnapshot"];\nconst DEAL_DELIVERY=[...DEAL,"latestDelivery"];\nconst DELIVERY=["deliverableFingerprint","summaryFingerprint","submittedAtMs"];
const SCOPE=["tenantId","dealId"];
const ACTOR=["role","actorId","userId","tenantId"];
const SNAP=["currency","grossMinor","feeMinor","netMinor","feeBps"];
const PAYLOAD_SUBMIT=["deliverableFingerprint","summaryFingerprint"];
const PAYLOAD_REVISION=["revisionReasonCode"];
const PAYLOAD_DISPUTE=["disputeReasonCode"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/, HASH=/^[a-f0-9]{64}$/, CUR=/^[A-Z]{3}$/;
const REVISION_REASONS=new Set(["incomplete","scope_mismatch","quality_issue","format_issue"]);
const DISPUTE_REASONS=new Set(["scope","quality","payment_terms","communication","safety"]);
function plain(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);return own.length===keys.length&&own.every(k=>typeof k==="string"&&keys.includes(k))&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v), n=v=>Number.isSafeInteger(v)&&v>=0;
const blocked=code=>({outcome:"blocked",code});
function unsafe(input){
 if(!plain(input,INPUT))return blocked("INPUT_SHAPE");
 const {deal:d,scope:s,actor:a,action,payload,expectedVersion,nowMs}=input;
 if((!plain(d,DEAL)&&!plain(d,DEAL_DELIVERY))||!plain(s,SCOPE)||!plain(a,ACTOR))return blocked("SHAPE_INVALID");
 if(![d.dealId,d.offerId,d.tenantId,d.creatorId,d.requesterId,s.tenantId,s.dealId,a.actorId,a.userId,a.tenantId].every(id)||!HASH.test(d.termsFingerprint))return blocked("IDENTITY_INVALID");
 if(!n(d.version)||!n(d.revisionCount)||d.revisionCount>3||!n(d.deadlineMs)||!n(expectedVersion)||!n(nowMs))return blocked("NUMERIC_INVALID");
 if(!plain(d.acceptedSnapshot,SNAP)||!CUR.test(d.acceptedSnapshot.currency)||!n(d.acceptedSnapshot.grossMinor)||!n(d.acceptedSnapshot.feeMinor)||!n(d.acceptedSnapshot.netMinor)||!n(d.acceptedSnapshot.feeBps)||d.acceptedSnapshot.feeBps>10000||!Number.isSafeInteger(d.acceptedSnapshot.feeMinor+d.acceptedSnapshot.netMinor)||d.acceptedSnapshot.grossMinor!==d.acceptedSnapshot.feeMinor+d.acceptedSnapshot.netMinor||d.acceptedSnapshot.grossMinor===0||d.acceptedSnapshot.netMinor===0)return blocked("SNAPSHOT_INVALID");\n if(["submitted","revision_requested","completed","disputed"].includes(d.status)&&(!plain(d.latestDelivery,DELIVERY)||!HASH.test(d.latestDelivery.deliverableFingerprint)||!HASH.test(d.latestDelivery.summaryFingerprint)||!n(d.latestDelivery.submittedAtMs)))return blocked("DELIVERY_RECORD_INVALID");\n if(!["submitted","revision_requested","completed","disputed"].includes(d.status)&&Object.hasOwn(d,"latestDelivery"))return blocked("DELIVERY_RECORD_INVALID");\n const snapshotFeeBps=d.acceptedSnapshot.feeMinor===0?0:Number((BigInt(d.acceptedSnapshot.feeMinor)*10000n+BigInt(d.acceptedSnapshot.grossMinor)-1n)/BigInt(d.acceptedSnapshot.grossMinor));\n if(snapshotFeeBps!==d.acceptedSnapshot.feeBps)return blocked("SNAPSHOT_FEE_INVALID");
 if(s.tenantId!==d.tenantId||s.dealId!==d.dealId||a.tenantId!==s.tenantId)return blocked("SCOPE_MISMATCH");
 const creator=a.role==="creator"&&a.userId===d.creatorId&&a.actorId===d.creatorId;
 const requester=a.role==="requester"&&a.userId===d.requesterId&&a.actorId===d.requesterId;
 if(!creator&&!requester)return blocked("ACTOR_DENIED");
 if(d.creatorId===d.requesterId)return blocked("PARTICIPANTS_INVALID");
 if(d.version!==expectedVersion)return blocked("VERSION_CONFLICT");
 if(d.status==="completed"||d.status==="cancelled"||d.status==="disputed")return blocked("TERMINAL_STATE");
 if(nowMs>d.deadlineMs&&action!=="dispute")return blocked("DEADLINE_PASSED");
 if(d.version===Number.MAX_SAFE_INTEGER)return blocked("VERSION_EXHAUSTED");
 let nextStatus, eventData={};
 if(action==="start_work"){
  if(d.status!=="accepted"||!creator||payload!==null)return blocked("START_NOT_ALLOWED");
  nextStatus="in_progress";
 }else if(action==="submit"){
  if(!["in_progress","revision_requested"].includes(d.status)||!creator||!plain(payload,PAYLOAD_SUBMIT)||!HASH.test(payload.deliverableFingerprint)||!HASH.test(payload.summaryFingerprint))return blocked("SUBMISSION_INVALID");
  nextStatus="submitted";eventData={deliverableFingerprint:payload.deliverableFingerprint,summaryFingerprint:payload.summaryFingerprint,submittedAtMs:nowMs};
 }else if(action==="accept"){
  if(d.status!=="submitted"||!requester||payload!==null||nowMs>d.deadlineMs)return blocked("ACCEPT_NOT_ALLOWED");
  nextStatus="completed";
 }else if(action==="request_revision"){
  if(d.status!=="submitted"||!requester||!plain(payload,PAYLOAD_REVISION)||!REVISION_REASONS.has(payload.revisionReasonCode)||d.revisionCount>=3)return blocked("REVISION_NOT_ALLOWED");
  nextStatus="revision_requested";eventData={revisionCount:d.revisionCount+1,revisionReasonCode:payload.revisionReasonCode};
 }else if(action==="dispute"){
  if(!["submitted","revision_requested"].includes(d.status)||!plain(payload,PAYLOAD_DISPUTE)||!DISPUTE_REASONS.has(payload.disputeReasonCode))return blocked("DISPUTE_NOT_ALLOWED");
  nextStatus="disputed";eventData={disputeReasonCode:payload.disputeReasonCode};
 }else if(action==="cancel"){
  if(d.status!=="accepted"||payload!==null)return blocked("CANCEL_NOT_ALLOWED");
  nextStatus="cancelled";
 }else return blocked("ACTION_INVALID");
 const next={...d,status:nextStatus,version:d.version+1};
 if(action==="request_revision")next.revisionCount=d.revisionCount+1;
 if(action==="submit")next.latestDelivery={...eventData};
 const event={type:action,dealId:d.dealId,tenantId:d.tenantId,creatorId:d.creatorId,requesterId:d.requesterId,from:d.status,to:nextStatus,version:next.version,atMs:nowMs,...eventData};
 return {outcome:"transition",deal:next,event,paymentAuthorized:false,executionAllowed:false};
}
export function creatorDeliveryTransition(input){try{return unsafe(input)}catch{return blocked("UNSAFE_INPUT")}}
