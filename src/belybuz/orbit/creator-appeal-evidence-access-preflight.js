/** BELYBUZ ORBIT appeal-evidence access preflight; metadata only. */
const INPUT=["appeal","decision","scope","actor","reviewer","access","evidence","nowMs"];
const APPEAL=["appealId","decisionId","creatorId","tenantId","decisionVersion","decisionFingerprint","status","submittedAtMs","reviewerAssignedId","reviewStartedAtMs","reviewDeadlineAtMs"];
const DECISION=["decisionId","creatorId","tenantId","decisionVersion","decisionFingerprint","status","decidedAtMs"];
const SCOPE=["appealId","creatorId","tenantId","purpose"];
const ACTOR=["role","actorId","userId","tenantId"];
const REVIEWER=["reviewerId","userId","tenantId","role","authorizationStatus","authorizationFingerprint","authorizationExpiresAtMs"];
const ACCESS=["requestId","appealId","decisionId","creatorId","tenantId","decisionVersion","decisionFingerprint","purpose","requestedEvidenceIds","requestedAtMs","expiresAtMs","policyVersion"];
const EVIDENCE=["evidenceId","appealId","decisionId","creatorId","tenantId","evidenceType","status","rightsStatus","redactionStatus","accessLevel","fingerprint","submittedAtMs","expiresAtMs"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const ALLOWED_EVIDENCE=new Set(["creator_submitted_summary","decision_notice","delivery_metadata","public_source_excerpt"]);
const blocked=code=>({outcome:"blocked",code});
function exact(value,keys){try{if(!value||typeof value!=="object"||Array.isArray(value))return false;const proto=Object.getPrototypeOf(value);if(proto!==Object.prototype&&proto!==null)return false;const own=Reflect.ownKeys(value);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(value,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
function boundedArray(value,max,min=0){try{if(!Array.isArray(value)||Object.getPrototypeOf(value)!==Array.prototype||value.length<min||value.length>max||Reflect.ownKeys(value).length!==value.length+1)return false;for(let i=0;i<value.length;i++){const d=Object.getOwnPropertyDescriptor(value,String(i));if(!d||!Object.hasOwn(d,"value")||!d.enumerable)return false}return true}catch{return false}}
const validId=v=>typeof v==="string"&&ID.test(v);
const validTime=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {appeal:p,decision:d,scope:s,actor:a,reviewer:r,access:q,evidence:e,nowMs}=x;
 if(!exact(p,APPEAL)||!exact(d,DECISION)||!exact(s,SCOPE)||!exact(a,ACTOR)||!exact(r,REVIEWER)||!exact(q,ACCESS)||!boundedArray(e,5,1)||!boundedArray(q.requestedEvidenceIds,5,1))return blocked("SHAPE_INVALID");
 const ids=[p.appealId,p.decisionId,p.creatorId,p.tenantId,p.decisionVersion,d.decisionId,d.creatorId,d.tenantId,d.decisionVersion,s.appealId,s.creatorId,s.tenantId,a.actorId,a.userId,a.tenantId,r.reviewerId,r.userId,r.tenantId,q.requestId,q.appealId,q.decisionId,q.creatorId,q.tenantId,q.decisionVersion,q.policyVersion,...q.requestedEvidenceIds,...e.map(v=>v.evidenceId)];
 const hashes=[p.decisionFingerprint,d.decisionFingerprint,r.authorizationFingerprint,q.decisionFingerprint,...e.map(v=>v.fingerprint)];
 const times=[p.submittedAtMs,p.reviewStartedAtMs,p.reviewDeadlineAtMs,d.decidedAtMs,r.authorizationExpiresAtMs,q.requestedAtMs,q.expiresAtMs,nowMs,...e.map(v=>v.submittedAtMs),...e.map(v=>v.expiresAtMs)];
 if(!ids.every(validId)||!hashes.every(v=>typeof v==="string"&&HASH.test(v))||!times.every(validTime))return blocked("IDENTITY_TIME_OR_FINGERPRINT_INVALID");
 if(p.status!=="review_in_progress"||p.reviewerAssignedId!==r.reviewerId||p.submittedAtMs<d.decidedAtMs||p.submittedAtMs>nowMs||p.reviewStartedAtMs<p.submittedAtMs||p.reviewStartedAtMs<d.decidedAtMs||p.reviewStartedAtMs>nowMs||p.reviewDeadlineAtMs<nowMs||p.reviewDeadlineAtMs<p.reviewStartedAtMs)return blocked("APPEAL_REVIEW_NOT_ACTIVE");
 if(d.status!=="finalized"||p.decisionId!==d.decisionId||p.creatorId!==d.creatorId||p.tenantId!==d.tenantId||p.decisionVersion!==d.decisionVersion||p.decisionFingerprint!==d.decisionFingerprint||p.decisionFingerprint!==q.decisionFingerprint)return blocked("DECISION_BINDING_MISMATCH");
 if(s.appealId!==p.appealId||s.creatorId!==p.creatorId||s.tenantId!==p.tenantId||s.purpose!=="creator_appeal_evidence_access_preflight"||a.role!=="appeal_reviewer"||a.actorId!==a.userId||a.userId!==r.userId||a.userId!==r.reviewerId||a.tenantId!==s.tenantId||r.tenantId!==s.tenantId||r.role!=="appeal_reviewer")return blocked("ACTOR_OR_SCOPE_MISMATCH");
 if(r.authorizationStatus!=="active"||r.authorizationExpiresAtMs<=nowMs)return blocked("REVIEWER_AUTHORIZATION_NOT_CURRENT");
 if(q.appealId!==p.appealId||q.decisionId!==d.decisionId||q.creatorId!==p.creatorId||q.tenantId!==p.tenantId||q.decisionVersion!==p.decisionVersion||q.purpose!=="creator_appeal_evidence_access_preflight"||q.requestedAtMs<p.reviewStartedAtMs||q.requestedAtMs>nowMs||q.expiresAtMs<=nowMs||q.expiresAtMs<=q.requestedAtMs||q.expiresAtMs-q.requestedAtMs>15*60*1000)return blocked("ACCESS_REQUEST_SCOPE_OR_WINDOW_INVALID");
 if(q.requestedEvidenceIds.length!==e.length||new Set(q.requestedEvidenceIds).size!==q.requestedEvidenceIds.length||new Set(e.map(v=>v.evidenceId)).size!==e.length||q.requestedEvidenceIds.some(id=>!e.some(v=>v.evidenceId===id)))return blocked("EVIDENCE_REQUEST_SET_MISMATCH");
 for(const item of e){
  if(!exact(item,EVIDENCE))return blocked("EVIDENCE_SHAPE_INVALID");
  if(![item.evidenceId,item.appealId,item.decisionId,item.creatorId,item.tenantId].every(validId)||!HASH.test(item.fingerprint)||!validTime(item.submittedAtMs)||!validTime(item.expiresAtMs))return blocked("EVIDENCE_METADATA_INVALID");
  if(item.appealId!==p.appealId||item.decisionId!==d.decisionId||item.creatorId!==p.creatorId||item.tenantId!==p.tenantId)return blocked("EVIDENCE_SCOPE_MISMATCH");
  if(!ALLOWED_EVIDENCE.has(item.evidenceType)||item.status!=="verified"||item.rightsStatus!=="cleared"||item.redactionStatus!=="verified"||item.accessLevel!=="summary_only")return blocked("EVIDENCE_NOT_MINIMIZED_OR_CLEARED");
  if(item.submittedAtMs>q.requestedAtMs||item.expiresAtMs<=nowMs||item.expiresAtMs>q.expiresAtMs)return blocked("EVIDENCE_TIME_INVALID");
 }
 if(new Set(e.map(v=>v.fingerprint)).size!==e.length)return blocked("DUPLICATE_EVIDENCE_FINGERPRINT");
 return {outcome:"appeal_evidence_access_preflight_valid",preflightValid:true,checkedEvidenceCount:e.length,reviewerAuthorizationVerified:false,accessGranted:false,evidenceFetchAllowed:false,evidenceDisclosed:false,rawEvidenceReturned:false,fullContentAccessAllowed:false,adjudicationPerformed:false,decisionChanged:false,paymentAuthorized:false,executionAllowed:false};
}
export function creatorAppealEvidenceAccessPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
