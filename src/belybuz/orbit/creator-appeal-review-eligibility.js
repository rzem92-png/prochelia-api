/**
 * BELYBUZ creator appeal reviewer eligibility preflight.
 * Validates metadata/attestation only; no reviewer assignment, evidence access or adjudication.
 */
const INPUT=["appeal","decision","scope","actor","independence","nowMs"];
const APPEAL=["appealId","decisionId","creatorId","tenantId","decisionVersion","decisionFingerprint","appealFingerprint","status","submittedAtMs","reviewDeadlineAtMs","reviewStartedAtMs","reviewerAssignedId","evidenceFingerprints"];
const DECISION=["decisionId","creatorId","tenantId","decisionVersion","decisionFingerprint","decisionMakerId","originalReviewerId","status","decidedAtMs","appealable"];
const SCOPE=["appealId","creatorId","tenantId","purpose"];
const ACTOR=["role","actorId","userId","tenantId"];
const INDEPENDENCE=["reviewerId","noConflictAttested","conflictCheckFingerprint","attestedAtMs","policyVersion"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/, HASH=/^[a-f0-9]{64}$/;
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
function arr(v,max,min=0){try{if(!Array.isArray(v)||Object.getPrototypeOf(v)!==Array.prototype||v.length<min||v.length>max||Reflect.ownKeys(v).length!==v.length+1)return false;for(let i=0;i<v.length;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d||!Object.hasOwn(d,"value")||!d.enumerable)return false}return true}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v), n=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {appeal:p,decision:d,scope:s,actor:a,independence:c,nowMs}=x;
 if(!exact(p,APPEAL)||!exact(d,DECISION)||!exact(s,SCOPE)||!exact(a,ACTOR)||!exact(c,INDEPENDENCE)||!arr(p.evidenceFingerprints,5))return blocked("SHAPE_INVALID");
 if(![p.appealId,p.decisionId,p.creatorId,p.tenantId,p.decisionVersion,d.decisionId,d.creatorId,d.tenantId,d.decisionVersion,d.decisionMakerId,c.reviewerId,c.policyVersion].every(id)||!HASH.test(p.decisionFingerprint)||!HASH.test(p.appealFingerprint)||!HASH.test(d.decisionFingerprint)||!HASH.test(c.conflictCheckFingerprint)||!n(p.submittedAtMs)||!n(p.reviewDeadlineAtMs)||!n(d.decidedAtMs)||!n(c.attestedAtMs)||!n(nowMs))return blocked("IDENTITY_OR_TIME_INVALID");
 if(d.originalReviewerId!==null&&!id(d.originalReviewerId))return blocked("ORIGINAL_REVIEWER_INVALID");
 if(![null].includes(p.reviewStartedAtMs)||p.reviewerAssignedId!==null)return blocked("REVIEW_ALREADY_STARTED_OR_ASSIGNED");
 if(p.status!=="submitted"&&p.status!=="pending_review")return blocked("APPEAL_NOT_REVIEWABLE");
 if(d.status!=="finalized"||d.appealable!==true)return blocked("DECISION_NOT_APPEALABLE");
 if(p.decisionId!==d.decisionId||p.creatorId!==d.creatorId||p.tenantId!==d.tenantId||p.decisionVersion!==d.decisionVersion||p.decisionFingerprint!==d.decisionFingerprint)return blocked("DECISION_BINDING_MISMATCH");
 if(s.appealId!==p.appealId||s.creatorId!==p.creatorId||s.tenantId!==p.tenantId||s.purpose!=="creator_appeal_review_eligibility_preflight"||a.tenantId!==s.tenantId||a.role!=="appeal_reviewer"||a.actorId!==a.userId||a.userId!==c.reviewerId)return blocked("SCOPE_OR_ACTOR_MISMATCH");
 if(c.noConflictAttested!==true||c.reviewerId===p.creatorId||c.reviewerId===d.decisionMakerId||c.reviewerId===d.originalReviewerId)return blocked("REVIEWER_CONFLICT");
 if(p.reviewDeadlineAtMs<p.submittedAtMs||p.submittedAtMs<d.decidedAtMs||p.submittedAtMs>nowMs||p.reviewDeadlineAtMs<nowMs||c.attestedAtMs<p.submittedAtMs||c.attestedAtMs>nowMs||nowMs-c.attestedAtMs>24*60*60*1000)return blocked("REVIEW_WINDOW_OR_ATTESTATION_STALE");
 if(new Set(p.evidenceFingerprints).size!==p.evidenceFingerprints.length||!p.evidenceFingerprints.every(h=>typeof h==="string"&&HASH.test(h)))return blocked("EVIDENCE_FINGERPRINTS_INVALID");
 return {outcome:"appeal_reviewer_eligibility_preflight_valid",preflightValid:true,appealId:p.appealId,decisionId:d.decisionId,creatorId:p.creatorId,tenantId:p.tenantId,reviewerId:c.reviewerId,independenceAttestationValidated:true,independenceVerified:false,reviewAuthorizationVerified:false,reviewerAssigned:false,reviewStarted:false,evidenceFetched:false,evidenceDisclosed:false,adjudicationPerformed:false,decisionChanged:false,rankingAllowed:false,paymentAuthorized:false,executionAllowed:false};
}
export function creatorAppealReviewerEligibilityPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
