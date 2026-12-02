/** Approval-to-transaction binding preflight. It authenticates nothing and executes nothing. */
import {creatorDataRightsOutboxManualRetryApprovalQuorumPreflight as quorumPreflight} from "./creator-data-rights-outbox-manual-retry-approval-quorum-preflight.js";
import {creatorDataRightsOutboxApprovalFreshnessRevocationPreflight as freshnessPreflight} from "./creator-data-rights-outbox-approval-freshness-revocation-preflight.js";
import {creatorDataRightsOutboxManualRetryStateTransitionPreflight as transitionPreflight} from "./creator-data-rights-outbox-manual-retry-state-transition-preflight.js";
import {creatorDataRightsOutboxManualRetryIdempotencyReplayPreflight as idempotencyPreflight} from "./creator-data-rights-outbox-manual-retry-idempotency-replay-preflight.js";
import {creatorDataRightsOutboxManualRetryAtomicTransactionPlanPreflight as transactionPlanPreflight} from "./creator-data-rights-outbox-manual-retry-atomic-transaction-plan-preflight.js";

const INPUT=["scope","request","approvalBundle","transition","prior","plan","nowMs"];
const SCOPE=["tenantId","eventId","consumer","purpose"];
const REQUEST=["requestId","idempotencyKey","deadLetterFingerprint","approvalFingerprint","requestedAction","requestedAtMs","expiresAtMs","requesterId"];
const BUNDLE=["policyFingerprint","requiredQuorum","maxAgeMs","quorumApprovals","freshnessApprovals"];
const QA=["reviewerId","deadLetterFingerprint","decision","approvedAtMs"];
const FA=["approvalId","reviewerId","policyFingerprint","approvedAtMs","expiresAtMs","revoked","revocationCheckedAtMs"];
const TRANSITION=["requestId","from","to","actorId","actorRole","transitionAtMs","transitionFingerprint"];
const PRIOR=["keyFingerprint","requestFingerprint","status","createdAtMs","expiresAtMs"];
const PLAN=["transactionId","requestFingerprint","idempotencyFingerprint","operations","plannedAtMs","deadlineMs"];
const OP=["operation","transactionId","tenantId","eventId","consumer","requestFingerprint","idempotencyFingerprint","order"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const blocked=code=>({outcome:"blocked",code,approvalCandidate:false,transitionCandidate:false,idempotencyCandidate:false,transactionCandidate:false,bindingsConsistent:false,authorityVerified:false,identityVerified:false,revocationVerified:false,persisted:false,stateAdvanced:false,retryScheduled:false,mutationPerformed:false,dispatchAttempted:false,executionAllowed:false});
function snapshotExact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return null;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return null;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return null;const out=Object.create(null);for(const k of keys){const d=Object.getOwnPropertyDescriptor(v,k);if(!d||!Object.hasOwn(d,"value")||!d.enumerable)return null;out[k]=d.value}return out}catch{return null}}
function snapshotDense(v,keys,min,max){try{if(!Array.isArray(v)||Object.getPrototypeOf(v)!==Array.prototype)return null;const ld=Object.getOwnPropertyDescriptor(v,"length");if(!ld||!Object.hasOwn(ld,"value")||ld.enumerable)return null;const len=ld.value;if(!Number.isInteger(len)||len<min||len>max)return null;const own=Reflect.ownKeys(v);if(own.length!==len+1||!own.every(k=>k==="length"||/^(0|[1-9][0-9]*)$/.test(k)&&Number(k)<len))return null;const out=[];for(let i=0;i<len;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d||!Object.hasOwn(d,"value")||!d.enumerable)return null;const x=snapshotExact(d.value,keys);if(!x)return null;out.push(x)}return out}catch{return null}}
function snapshotOps(v){return snapshotDense(v,OP,3,3)}
const id=v=>typeof v==="string"&&ID.test(v),tm=v=>Number.isSafeInteger(v)&&v>=0;
const sorted=(a,key)=>a.slice().sort((x,y)=>x[key]<y[key]?-1:x[key]>y[key]?1:0);
const json=v=>JSON.stringify(v);
async function digest(text){if(!globalThis.crypto?.subtle)return null;const bytes=await globalThis.crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));return [...new Uint8Array(bytes)].map(v=>v.toString(16).padStart(2,"0")).join("")}
function requestFingerprint(s,r){return json([s.tenantId,s.eventId,s.consumer,r.deadLetterFingerprint,r.approvalFingerprint,r.requestedAction,r.requesterId,r.requestedAtMs,r.expiresAtMs])}
function approvalCanonical(s,r,b,q,f){return json({tenantId:s.tenantId,eventId:s.eventId,consumer:s.consumer,requestId:r.requestId,requesterId:r.requesterId,deadLetterFingerprint:r.deadLetterFingerprint,requestedAction:r.requestedAction,requestedAtMs:r.requestedAtMs,expiresAtMs:r.expiresAtMs,policyFingerprint:b.policyFingerprint,requiredQuorum:b.requiredQuorum,maxAgeMs:b.maxAgeMs,quorumApprovals:sorted(q,"reviewerId").map(v=>({reviewerId:v.reviewerId,deadLetterFingerprint:v.deadLetterFingerprint,decision:v.decision,approvedAtMs:v.approvedAtMs})),freshnessApprovals:sorted(f,"reviewerId").map(v=>({approvalId:v.approvalId,reviewerId:v.reviewerId,policyFingerprint:v.policyFingerprint,approvedAtMs:v.approvedAtMs,expiresAtMs:v.expiresAtMs,revoked:v.revoked,revocationCheckedAtMs:v.revocationCheckedAtMs}))})}
async function evaluate(input){
 const x=snapshotExact(input,INPUT);if(!x)return blocked("INPUT_SHAPE");
 const s=snapshotExact(x.scope,SCOPE),r=snapshotExact(x.request,REQUEST),b=snapshotExact(x.approvalBundle,BUNDLE),t=snapshotExact(x.transition,TRANSITION),p=x.prior===null?null:snapshotExact(x.prior,PRIOR),rawPlan=snapshotExact(x.plan,PLAN),ops=rawPlan&&snapshotOps(rawPlan.operations);
 if(!s||!r||!b||!t||(x.prior!==null&&!p)||!rawPlan||!ops)return blocked("SHAPE_INVALID");
 const plan=Object.assign(Object.create(null),rawPlan);plan.operations=ops;
 const q=snapshotDense(b.quorumApprovals,QA,2,20),f=snapshotDense(b.freshnessApprovals,FA,2,20);if(!q||!f)return blocked("APPROVAL_ARRAY_INVALID");
 if(![s.tenantId,s.eventId,s.consumer,s.purpose,r.requestId,r.requesterId,t.requestId,t.actorId,t.actorRole,plan.transactionId].every(id)||!HASH.test(r.idempotencyKey)||!HASH.test(r.deadLetterFingerprint)||!HASH.test(r.approvalFingerprint)||!HASH.test(b.policyFingerprint)||!tm(x.nowMs)||!tm(r.requestedAtMs)||!tm(r.expiresAtMs)||!tm(t.transitionAtMs)||!HASH.test(t.transitionFingerprint)||!HASH.test(plan.requestFingerprint)||!HASH.test(plan.idempotencyFingerprint)||!tm(plan.plannedAtMs)||!tm(plan.deadlineMs)||!Number.isInteger(b.requiredQuorum)||b.requiredQuorum<2||b.requiredQuorum>5||!Number.isInteger(b.maxAgeMs)||b.maxAgeMs<60000||b.maxAgeMs>3600000||r.requestedAction!=="manual_retry_review")return blocked("VALUE_INVALID");
 if(s.purpose!=="creator_data_rights_outbox_manual_retry_approval_transaction_binding_preflight")return blocked("PURPOSE_INVALID");
 if(r.requestedAtMs>x.nowMs+30000||r.expiresAtMs<=x.nowMs||r.expiresAtMs<=r.requestedAtMs||r.expiresAtMs-r.requestedAtMs>3600000)return blocked("REQUEST_TIME_INVALID");
 if(q.length!==f.length||q.length<b.requiredQuorum)return blocked("APPROVAL_SET_MISMATCH");
 const qBy=new Map(q.map(v=>[v.reviewerId,v]));for(const v of f){const a=qBy.get(v.reviewerId);if(!a||a.approvedAtMs!==v.approvedAtMs||a.deadLetterFingerprint!==r.deadLetterFingerprint||a.decision!=="approve")return blocked("APPROVAL_SET_MISMATCH")}
 const actor=qBy.get(t.actorId);if(!actor||t.actorId===r.requesterId||!["rights_supervisor","compliance_officer"].includes(t.actorRole))return blocked("ACTOR_APPROVAL_BINDING_INVALID");
 if(t.requestId!==r.requestId||t.from!=="approved"||t.to!=="queued_for_manual_retry_review"||t.transitionAtMs<Math.max(...q.map(v=>v.approvedAtMs)))return blocked("TRANSITION_STAGE_INVALID");
 const aFp=await digest(approvalCanonical(s,r,b,q,f));if(!aFp)return blocked("CRYPTO_UNAVAILABLE");if(aFp!==r.approvalFingerprint)return blocked("APPROVAL_FINGERPRINT_INVALID");
 const reqFp=requestFingerprint(s,r),reqHash=await digest(reqFp);if(!reqHash)return blocked("CRYPTO_UNAVAILABLE");
 const transitionFp=await digest(json([s.tenantId,s.eventId,s.consumer,r.requestId,t.from,t.to,t.actorId,t.actorRole,t.transitionAtMs,reqHash,aFp]));if(!transitionFp)return blocked("CRYPTO_UNAVAILABLE");if(transitionFp!==t.transitionFingerprint)return blocked("TRANSITION_FINGERPRINT_INVALID");
 const idFp=await digest(json([s.tenantId,s.eventId,s.consumer,r.requestId,r.idempotencyKey,reqHash]));if(!idFp)return blocked("CRYPTO_UNAVAILABLE");
 const txId=await digest(json([s.tenantId,s.eventId,s.consumer,r.requestId,reqHash,idFp]));if(!txId)return blocked("CRYPTO_UNAVAILABLE");
 if(plan.transactionId!==txId||plan.requestFingerprint!==reqHash||plan.idempotencyFingerprint!==idFp)return blocked("TRANSACTION_BINDING_INVALID");
 if(plan.plannedAtMs<t.transitionAtMs||plan.deadlineMs>r.expiresAtMs)return blocked("TRANSACTION_CHRONOLOGY_INVALID");
 const qResult=quorumPreflight({scope:{tenantId:s.tenantId,eventId:s.eventId,consumer:s.consumer,purpose:"creator_data_rights_outbox_manual_retry_approval_quorum_preflight"},request:{deadLetterFingerprint:r.deadLetterFingerprint,requestedAction:r.requestedAction,requestedAtMs:r.requestedAtMs,expiresAtMs:r.expiresAtMs,approvals:q,requiredQuorum:b.requiredQuorum,requesterId:r.requesterId},nowMs:x.nowMs});
 if(qResult.outcome!=="manual_retry_quorum_candidate"||qResult.authorityGranted!==false)return blocked("APPROVAL_QUORUM_BLOCKED");
 const fResult=freshnessPreflight({scope:{tenantId:s.tenantId,eventId:s.eventId,consumer:s.consumer,purpose:"creator_data_rights_outbox_approval_freshness_revocation_preflight"},approvals:f,policy:{policyFingerprint:b.policyFingerprint,maxAgeMs:b.maxAgeMs,requiredQuorum:b.requiredQuorum,requesterId:r.requesterId},nowMs:x.nowMs});
 if(fResult.outcome!=="approval_freshness_candidate"||fResult.revocationVerified!==false||fResult.authorityGranted!==false)return blocked("APPROVAL_FRESHNESS_BLOCKED");
 const tResult=transitionPreflight({scope:{tenantId:s.tenantId,eventId:s.eventId,consumer:s.consumer,purpose:"creator_data_rights_outbox_manual_retry_state_transition_preflight"},transition:t,nowMs:x.nowMs});
 if(tResult.outcome!=="retry_state_transition_candidate"||tResult.stateAdvanced!==false||tResult.executionAllowed!==false)return blocked("TRANSITION_BLOCKED");
 const iResult=idempotencyPreflight({scope:{tenantId:s.tenantId,eventId:s.eventId,consumer:s.consumer,purpose:"creator_data_rights_outbox_manual_retry_idempotency_replay_preflight"},request:{idempotencyKey:r.idempotencyKey,deadLetterFingerprint:r.deadLetterFingerprint,approvalFingerprint:r.approvalFingerprint,requestedAction:r.requestedAction,requestedAtMs:r.requestedAtMs,expiresAtMs:r.expiresAtMs,requesterId:r.requesterId},prior:p,nowMs:x.nowMs});
 if(iResult.outcome!=="retry_request_idempotency_candidate"||iResult.replayAllowed!==false||iResult.persisted!==false||iResult.requestFingerprint!==reqFp)return blocked("IDEMPOTENCY_BLOCKED");
 const planResult=transactionPlanPreflight({scope:{tenantId:s.tenantId,eventId:s.eventId,consumer:s.consumer,purpose:"creator_data_rights_outbox_manual_retry_atomic_transaction_plan_preflight"},plan,nowMs:x.nowMs});
 if(planResult.outcome!=="retry_atomic_transaction_candidate"||planResult.transactionExecuted!==false||planResult.storageAtomicityVerified!==false||planResult.executionAllowed!==false)return blocked("TRANSACTION_PLAN_BLOCKED");
 return {outcome:"retry_approval_transaction_binding_candidate",scopeBound:true,requestBound:true,approvalCandidate:true,approvalFingerprintConsistent:true,transitionCandidate:true,transitionFingerprintConsistent:true,idempotencyCandidate:true,transactionCandidate:true,transactionFingerprintConsistent:true,bindingsConsistent:true,authorityVerified:false,identityVerified:false,revocationVerified:false,approvalVerified:false,persisted:false,stateAdvanced:false,retryScheduled:false,transactionExecuted:false,storageAtomicityVerified:false,mutationPerformed:false,dispatchAttempted:false,executionAllowed:false};
}
export async function creatorDataRightsOutboxManualRetryApprovalTransactionBindingPreflight(input){try{return await evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
