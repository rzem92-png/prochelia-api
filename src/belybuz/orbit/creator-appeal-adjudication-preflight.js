/** BELYBUZ ORBIT creator-appeal adjudication proposal preflight; metadata only. */
const INPUT=["appeal","decision","reviewer","scope","review","proposal","nowMs"];
const APPEAL=["appealId","decisionId","creatorId","tenantId","decisionVersion","decisionFingerprint","status","submittedAtMs","reviewerAssignedId","reviewStartedAtMs","reviewDeadlineAtMs"];
const DECISION=["decisionId","creatorId","tenantId","decisionVersion","decisionFingerprint","status","decidedAtMs"];
const REVIEWER=["reviewerId","userId","tenantId","role","authorizationStatus","authorizationFingerprint","authorizationExpiresAtMs"];
const SCOPE=["appealId","creatorId","tenantId","purpose"];
const REVIEW=["reviewId","appealId","reviewerId","tenantId","status","evidenceFingerprints","startedAtMs","completedAtMs"];
const PROPOSAL=["proposalId","appealId","decisionId","creatorId","tenantId","decisionVersion","baseDecisionFingerprint","reviewerId","reviewId","evidenceFingerprints","outcome","reasonCode","rationaleFingerprint","proposedAtMs","policyVersion"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const OUTCOMES=new Set(["uphold","overturn","remand"]);
const REASONS=new Set(["evidence_incomplete","evidence_inaccurate","process_violation","new_material_evidence","decision_consistent","other_allowlisted"]);
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
function arr(v,max,min=0){try{if(!Array.isArray(v)||Object.getPrototypeOf(v)!==Array.prototype||v.length<min||v.length>max||Reflect.ownKeys(v).length!==v.length+1)return false;for(let i=0;i<v.length;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d||!Object.hasOwn(d,"value")||!d.enumerable)return false}return true}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const hash=v=>typeof v==="string"&&HASH.test(v);
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {appeal:a,decision:d,reviewer:r,scope:s,review:w,proposal:p,nowMs}=x;
 if(!exact(a,APPEAL)||!exact(d,DECISION)||!exact(r,REVIEWER)||!exact(s,SCOPE)||!exact(w,REVIEW)||!exact(p,PROPOSAL)||!arr(w.evidenceFingerprints,5,1)||!arr(p.evidenceFingerprints,5,1))return blocked("SHAPE_INVALID");
 const ids=[a.appealId,a.decisionId,a.creatorId,a.tenantId,a.decisionVersion,d.decisionId,d.creatorId,d.tenantId,d.decisionVersion,r.reviewerId,r.userId,r.tenantId,s.appealId,s.creatorId,s.tenantId,w.reviewId,w.appealId,w.reviewerId,w.tenantId,p.proposalId,p.appealId,p.decisionId,p.creatorId,p.tenantId,p.decisionVersion,p.reviewerId,p.reviewId,p.policyVersion];
 const hashes=[a.decisionFingerprint,d.decisionFingerprint,r.authorizationFingerprint,p.baseDecisionFingerprint,p.rationaleFingerprint,...w.evidenceFingerprints,...p.evidenceFingerprints];
 const times=[a.submittedAtMs,a.reviewStartedAtMs,a.reviewDeadlineAtMs,d.decidedAtMs,r.authorizationExpiresAtMs,w.startedAtMs,w.completedAtMs,p.proposedAtMs,nowMs];
 if(!ids.every(id)||!hashes.every(hash)||!times.every(time))return blocked("IDENTITY_TIME_OR_FINGERPRINT_INVALID");
 if(a.status!=="review_in_progress"||a.reviewerAssignedId!==r.reviewerId||a.submittedAtMs<d.decidedAtMs||a.submittedAtMs>nowMs||a.reviewStartedAtMs<a.submittedAtMs||a.reviewStartedAtMs>nowMs||a.reviewDeadlineAtMs<nowMs||a.reviewDeadlineAtMs<a.reviewStartedAtMs)return blocked("APPEAL_REVIEW_NOT_ACTIVE");
 if(d.status!=="finalized"||a.decisionId!==d.decisionId||a.creatorId!==d.creatorId||a.tenantId!==d.tenantId||a.decisionVersion!==d.decisionVersion||a.decisionFingerprint!==d.decisionFingerprint||p.baseDecisionFingerprint!==d.decisionFingerprint)return blocked("DECISION_BINDING_MISMATCH");
 if(r.role!=="appeal_reviewer"||r.authorizationStatus!=="active"||r.authorizationExpiresAtMs<=nowMs||r.userId!==r.reviewerId||r.reviewerId!==a.reviewerAssignedId||r.tenantId!==a.tenantId)return blocked("REVIEWER_AUTHORIZATION_NOT_CURRENT");
 if(s.appealId!==a.appealId||s.creatorId!==a.creatorId||s.tenantId!==a.tenantId||s.purpose!=="creator_appeal_adjudication_preflight")return blocked("SCOPE_MISMATCH");
 if(w.status!=="completed"||w.appealId!==a.appealId||w.reviewerId!==r.reviewerId||w.tenantId!==a.tenantId||w.startedAtMs<a.reviewStartedAtMs||w.startedAtMs>w.completedAtMs||w.completedAtMs>nowMs||w.completedAtMs>a.reviewDeadlineAtMs||w.evidenceFingerprints.length!==p.evidenceFingerprints.length||new Set(w.evidenceFingerprints).size!==w.evidenceFingerprints.length||new Set(p.evidenceFingerprints).size!==p.evidenceFingerprints.length||w.evidenceFingerprints.some(h=>!p.evidenceFingerprints.includes(h)))return blocked("REVIEW_COMPLETION_OR_EVIDENCE_BINDING_INVALID");
 if(p.appealId!==a.appealId||p.decisionId!==d.decisionId||p.creatorId!==a.creatorId||p.tenantId!==a.tenantId||p.decisionVersion!==a.decisionVersion||p.reviewerId!==r.reviewerId||p.reviewId!==w.reviewId||p.proposedAtMs<w.completedAtMs||p.proposedAtMs>nowMs||!OUTCOMES.has(p.outcome)||!REASONS.has(p.reasonCode))return blocked("PROPOSAL_BINDING_OR_POLICY_INVALID");
 return {outcome:"appeal_adjudication_preflight_valid",preflightValid:true,proposalId:p.proposalId,outcomeProposed:p.outcome,reviewEvidenceCount:p.evidenceFingerprints.length,reviewerAuthorizationVerified:false,adjudicationAuthorized:false,adjudicationPerformed:false,decisionFinalized:false,decisionMutated:false,appealClosed:false,creatorNotified:false,paymentAuthorized:false,executionAllowed:false};
}
export function creatorAppealAdjudicationPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
