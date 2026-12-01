/**
 * BELYBUZ creator appeal submission preflight.
 * Eligibility only: no adjudication, evidence access, persistence or notification.
 */
const INPUT=["decision","appeal","priorAppeals","scope","actor","nowMs"];
const DECISION=["decisionId","creatorId","tenantId","decisionType","decisionStatus","decisionVersion","decisionFingerprint","decidedAtMs","appealable"];
const APPEAL=["appealId","decisionId","creatorId","tenantId","decisionFingerprint","appealFingerprint","reasonCode","submittedAtMs","evidenceFingerprints"];
const PRIOR=["appealId","decisionId","creatorId","tenantId","decisionVersion","appealFingerprint","status"];
const SCOPE=["creatorId","tenantId","purpose"];
const ACTOR=["role","actorId","userId","tenantId"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;const HASH=/^[a-f0-9]{64}$/;
const TYPES=new Set(["content_restriction","opportunity_rejection","trust_evidence_rejection","account_action","payment_review_outcome"]);
const REASONS=new Set(["decision_error","new_information","process_irregularity","policy_misapplied","identity_or_scope_error"]);
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
function arr(v,max,min=1){try{if(!Array.isArray(v)||Object.getPrototypeOf(v)!==Array.prototype||v.length<min||v.length>max||Reflect.ownKeys(v).length!==v.length+1)return false;for(let i=0;i<v.length;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d||!Object.hasOwn(d,"value")||!d.enumerable)return false}return true}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v), n=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {decision:d,appeal:p,priorAppeals:prior,scope:s,actor:a,nowMs}=x;
 if(!exact(d,DECISION)||!exact(p,APPEAL)||!exact(s,SCOPE)||!exact(a,ACTOR)||!arr(p.evidenceFingerprints,5)||!arr(prior,20,0))return blocked("SHAPE_INVALID");
 if(![d.decisionId,d.creatorId,d.tenantId,d.decisionVersion,p.appealId,p.decisionId,p.creatorId,p.tenantId].every(id)||![d.decisionFingerprint,p.decisionFingerprint,p.appealFingerprint,...p.evidenceFingerprints].every(v=>typeof v==="string"&&HASH.test(v))||![d.decidedAtMs,p.submittedAtMs,nowMs].every(n))return blocked("IDENTITY_OR_TIME_INVALID");
 if(!TYPES.has(d.decisionType)||d.decisionStatus!=="finalized"||d.appealable!==true)return blocked("DECISION_NOT_APPEALABLE");
 if(p.decisionId!==d.decisionId||p.creatorId!==d.creatorId||p.tenantId!==d.tenantId||p.decisionFingerprint!==d.decisionFingerprint)return blocked("DECISION_BINDING_MISMATCH");
 if(s.creatorId!==d.creatorId||s.tenantId!==d.tenantId||s.purpose!=="creator_appeal_submission_preflight"||a.tenantId!==d.tenantId||a.role!=="creator"||a.actorId!==a.userId||a.userId!==d.creatorId)return blocked("SCOPE_OR_ACTOR_MISMATCH");
 if(!REASONS.has(p.reasonCode)||p.submittedAtMs>nowMs||d.decidedAtMs>nowMs||p.submittedAtMs<d.decidedAtMs||nowMs-d.decidedAtMs>30*24*60*60*1000)return blocked("APPEAL_WINDOW_OR_REASON_INVALID");
 if(new Set(p.evidenceFingerprints).size!==p.evidenceFingerprints.length)return blocked("DUPLICATE_EVIDENCE");
 const priorIds=new Set(),priorHashes=new Set();
 for(const q of prior){if(!exact(q,PRIOR)||![q.appealId,q.decisionId,q.creatorId,q.tenantId,q.decisionVersion].every(id)||!HASH.test(q.appealFingerprint)||!["pending","under_review","closed","withdrawn"].includes(q.status))return blocked("PRIOR_APPEAL_INVALID");if(priorIds.has(q.appealId)||priorHashes.has(q.appealFingerprint))return blocked("PRIOR_APPEAL_DUPLICATE");priorIds.add(q.appealId);priorHashes.add(q.appealFingerprint);if(q.appealId===p.appealId){if(q.appealFingerprint===p.appealFingerprint&&q.decisionId===d.decisionId&&q.creatorId===d.creatorId&&q.tenantId===d.tenantId&&q.decisionVersion===d.decisionVersion)return {outcome:"appeal_submission_idempotent_replay",appealId:p.appealId,decisionId:d.decisionId,appealPersisted:false,adjudicationPerformed:false,executionAllowed:false};return blocked("APPEAL_IDEMPOTENCY_CONFLICT")}if(q.decisionId===d.decisionId&&q.creatorId===d.creatorId&&q.tenantId===d.tenantId&&q.decisionVersion===d.decisionVersion)return blocked("APPEAL_ALREADY_EXISTS_FOR_DECISION_VERSION")}
 return {outcome:"appeal_submission_preflight_eligible",appealId:p.appealId,decisionId:d.decisionId,creatorId:d.creatorId,tenantId:d.tenantId,decisionVersion:d.decisionVersion,reasonCode:p.reasonCode,evidenceFingerprints:p.evidenceFingerprints,reviewRequired:true,reviewerAssigned:false,decisionChanged:false,appealPersisted:false,evidenceFetched:false,evidenceDisclosed:false,adjudicationPerformed:false,rankingAllowed:false,executionAllowed:false};
}
export function creatorAppealSubmissionPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
