/** ORBIT request lifecycle transition preflight; pure and non-mutating. */
const INPUT=["scope","request","transition","actor","existingAction","nowMs"];
const SCOPE=["tenantId","ownerActorId","purpose"];
const REQUEST=["requestId","tenantId","ownerActorId","status","version","requestFingerprint","createdAtMs","updatedAtMs"];
const TRANSITION=["fromStatus","toStatus","expectedVersion","nextVersion","actionId","transitionFingerprint","reasonCode","requestedAtMs","evidenceFingerprint","releaseEvidence"];
const ACTOR=["actorId","tenantId","role","authenticationStatus","issuedAtMs","expiresAtMs","revocationCheckedAtMs","fingerprint"];
const EXISTING=["tenantId","requestId","actorId","actionId","transitionFingerprint","fromStatus","toStatus","nextVersion","createdAtMs","expiresAtMs"];
const RELEASE=["tenantId","requestId","requestFingerprint","version","testsStatus","securityReviewStatus","stagingStatus","approvalStatus","approverId","reviewerId","releaseFingerprint","issuedAtMs","expiresAtMs"];
const STATUS=new Set(["received","triage","discovery","existing_solution","workflow_composition","clarification_needed","candidate_gap","product_spec","approved_prototype","sandbox_build","tests","security_review","preview","release_review","available","iteration","paused","withdrawn","rejected","blocked","retired"]);
const ADVANCED=new Set(["candidate_gap","product_spec","approved_prototype","sandbox_build","tests","security_review","preview","release_review","available"]);
const REASONS=new Set(["creator_requested","privacy_request","not_needed","triage_completed","discovery_result","spec_approved","prototype_authorized","build_complete","tests_passed","security_review_passed","preview_ready","release_approved","paused","blocked","rejected","retired","iteration_requested","resume_requested","other"]);
const MAP={
 received:{triage:"product_triage",withdrawn:"creator"},
 triage:{discovery:"product_triage",clarification_needed:"product_triage",rejected:"product_triage",withdrawn:"creator"},
 discovery:{existing_solution:"product_triage",workflow_composition:"product_triage",clarification_needed:"product_triage",candidate_gap:"product_triage",blocked:"product_triage",withdrawn:"creator"},
 clarification_needed:{discovery:"product_triage",rejected:"product_triage",withdrawn:"creator"},
 candidate_gap:{product_spec:"product_manager",rejected:"product_manager",paused:"product_manager",withdrawn:"creator"},
 product_spec:{approved_prototype:"product_manager",rejected:"product_manager",paused:"product_manager",withdrawn:"creator"},
 approved_prototype:{sandbox_build:"tool_builder",blocked:"tool_builder",paused:"tool_builder",withdrawn:"creator"},
 sandbox_build:{tests:"tool_builder",blocked:"tool_builder",paused:"tool_builder",withdrawn:"creator"},
 tests:{security_review:"test_reviewer",sandbox_build:"test_reviewer",blocked:"test_reviewer",paused:"test_reviewer",withdrawn:"creator"},
 security_review:{preview:"security_reviewer",sandbox_build:"security_reviewer",blocked:"security_reviewer",paused:"security_reviewer",withdrawn:"creator"},
 preview:{release_review:"product_manager",sandbox_build:"product_manager",blocked:"product_manager",paused:"product_manager",withdrawn:"creator"},
 release_review:{available:"release_approver",blocked:"release_approver",paused:"release_approver",withdrawn:"creator"},
 available:{iteration:"release_approver",retired:"release_approver",paused:"release_approver"},
 iteration:{sandbox_build:"product_manager",retired:"product_manager",paused:"product_manager"},
 paused:{discovery:"product_manager",candidate_gap:"product_manager",product_spec:"product_manager",approved_prototype:"product_manager",sandbox_build:"product_manager",tests:"product_manager",security_review:"product_manager",preview:"product_manager",release_review:"product_manager"}
};
const ID=/^[A-Za-z0-9._:-]{1,128}$/;const HASH=/^[a-f0-9]{64}$/;const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);const hash=v=>typeof v==="string"&&HASH.test(v);const n=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {scope:s,request:q,transition:t,actor:a,existingAction:old,nowMs}=x;
 if(!exact(s,SCOPE)||!exact(q,REQUEST)||!exact(t,TRANSITION)||!exact(a,ACTOR))return blocked("SHAPE_INVALID");
 if(![s.tenantId,s.ownerActorId,q.requestId,q.tenantId,q.ownerActorId,t.actionId,a.actorId,a.tenantId].every(id)||!hash(q.requestFingerprint)||!hash(t.transitionFingerprint)||![q.version,t.expectedVersion,t.nextVersion,q.createdAtMs,q.updatedAtMs,t.requestedAtMs,a.issuedAtMs,a.expiresAtMs,a.revocationCheckedAtMs,nowMs].every(n)||t.evidenceFingerprint!==null&&!hash(t.evidenceFingerprint))return blocked("VALUE_INVALID");
 if(!STATUS.has(q.status)||!STATUS.has(t.fromStatus)||!STATUS.has(t.toStatus)||!REASONS.has(t.reasonCode))return blocked("STATUS_OR_REASON_INVALID");
 if(s.purpose!=="orbit_tool_request_lifecycle_transition_preflight"||s.tenantId!==q.tenantId||s.ownerActorId!==q.ownerActorId||q.tenantId!==a.tenantId)return blocked("SCOPE_BINDING_INVALID");
 if(q.createdAtMs>q.updatedAtMs||q.updatedAtMs>nowMs||t.requestedAtMs<q.updatedAtMs||t.requestedAtMs>nowMs)return blocked("CHRONOLOGY_INVALID");
 if(q.version!==t.expectedVersion||t.nextVersion!==q.version+1||!Number.isSafeInteger(q.version+1))return blocked("VERSION_CONFLICT");
 if(t.fromStatus!==q.status)return blocked("STATUS_CONFLICT");
 if(a.authenticationStatus!=="authenticated"||a.expiresAtMs<=nowMs||a.issuedAtMs>nowMs||a.revocationCheckedAtMs>nowMs||a.revocationCheckedAtMs<a.issuedAtMs||nowMs-a.issuedAtMs>300000||nowMs-a.revocationCheckedAtMs>300000)return blocked("ACTOR_AUTH_STALE");
 const role=MAP[q.status]?.[t.toStatus];
 if(!role||role!==a.role)return blocked("TRANSITION_NOT_ALLOWED");
 if(role==="creator"&&a.actorId!==q.ownerActorId)return blocked("OWNER_REQUIRED");
 if(role!=="creator"&&a.actorId===q.ownerActorId)return blocked("OWNER_ROLE_SEPARATION");
 if(t.toStatus==="withdrawn"&&!["creator_requested","privacy_request","not_needed","other"].includes(t.reasonCode))return blocked("WITHDRAWAL_REASON_INVALID");
 if(t.toStatus!=="withdrawn"&&["creator_requested","privacy_request","not_needed"].includes(t.reasonCode))return blocked("REASON_INVALID");
 if(ADVANCED.has(t.toStatus)&&!hash(t.evidenceFingerprint))return blocked("TRANSITION_EVIDENCE_REQUIRED");
 if(t.toStatus==="available"){
  if(!exact(t.releaseEvidence,RELEASE))return blocked("RELEASE_EVIDENCE_SHAPE_INVALID");
  const r=t.releaseEvidence;
  if(![r.tenantId,r.requestId,r.approverId,r.reviewerId].every(id)||!hash(r.requestFingerprint)||!hash(r.releaseFingerprint)||![r.issuedAtMs,r.expiresAtMs].every(n))return blocked("RELEASE_EVIDENCE_INVALID");
  if(r.tenantId!==q.tenantId||r.requestId!==q.requestId||r.requestFingerprint!==q.requestFingerprint||r.version!==t.nextVersion||t.evidenceFingerprint!==r.releaseFingerprint)return blocked("RELEASE_EVIDENCE_SCOPE_INVALID");
  if(r.testsStatus!=="passed"||r.securityReviewStatus!=="approved"||r.stagingStatus!=="passed"||r.approvalStatus!=="approved"||r.approverId!==a.actorId||r.reviewerId===r.approverId)return blocked("RELEASE_EVIDENCE_INCOMPLETE");
  if(r.issuedAtMs<q.updatedAtMs||r.issuedAtMs>nowMs||r.expiresAtMs<=nowMs||r.expiresAtMs<=r.issuedAtMs||nowMs-r.issuedAtMs>86400000)return blocked("RELEASE_EVIDENCE_STALE");
 }else if(t.releaseEvidence!==null)return blocked("UNEXPECTED_RELEASE_EVIDENCE");
 if(old!==null){
  if(!exact(old,EXISTING))return blocked("EXISTING_ACTION_INVALID");
  if(![old.tenantId,old.requestId,old.actorId,old.actionId].every(id)||!hash(old.transitionFingerprint)||!STATUS.has(old.fromStatus)||!STATUS.has(old.toStatus)||![old.nextVersion,old.createdAtMs,old.expiresAtMs].every(n)||old.createdAtMs>nowMs||old.expiresAtMs<=old.createdAtMs)return blocked("EXISTING_ACTION_INVALID");
  if(old.tenantId!==q.tenantId||old.requestId!==q.requestId||old.actorId!==a.actorId||old.actionId!==t.actionId)return blocked("ACTION_SCOPE_CONFLICT");
  if(old.expiresAtMs<=nowMs)return blocked("ACTION_RECORD_EXPIRED");
  if(old.transitionFingerprint!==t.transitionFingerprint||old.fromStatus!==t.fromStatus||old.toStatus!==t.toStatus||old.nextVersion!==t.nextVersion)return blocked("ACTION_FINGERPRINT_CONFLICT");
  return {outcome:"transition_replay_candidate",preflightValid:true,actionId:t.actionId,transitionFingerprint:t.transitionFingerprint,requestId:q.requestId,fromStatus:t.fromStatus,toStatus:t.toStatus,nextVersion:t.nextVersion,recordLookupPerformed:false,absenceVerified:false,replayDisclosureAllowed:false,replayPerformed:false,transitionExecuted:false,stateChanged:false,processingCancellationRequested:false,executionAllowed:false};
 }
 return {outcome:t.toStatus==="withdrawn"?"withdrawal_candidate":"transition_candidate",preflightValid:true,requestScopeBound:true,versionChecked:true,statusChecked:true,roleChecked:true,actorFreshByProvidedClock:true,evidenceFingerprintBound:ADVANCED.has(t.toStatus),releaseEvidenceValidated:t.toStatus==="available",transitionLookupPerformed:false,absenceVerified:false,transitionAllowed:false,transitionExecuted:false,stateChanged:false,processingCancellationRequested:false,availablePublished:false,releaseApproved:false,persistencePerformed:false,executionAllowed:false};
}
export function orbitToolRequestLifecycleTransitionPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
