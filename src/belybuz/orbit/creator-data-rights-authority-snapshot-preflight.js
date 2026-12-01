/** CB-007 authority snapshot preflight. It does not authenticate authority or authorize a decision. */
const INPUT=["request","decision","authority","scope","nowMs"];
const REQUEST=["requestId","subjectId","tenantId","actorId","verifierId","rightType","status","requestFingerprint","policyFingerprint","deadlineAtMs","purpose"];
const DECISION=["decisionId","requestId","subjectId","tenantId","decisionMakerId","decisionMakerRole","rightType","outcome","status","decisionFingerprint","policyFingerprint","proposedAtMs","expiresAtMs","legalReviewRequired","approvalsRequired"];
const AUTHORITY=["authorityId","principalId","tenantId","role","resourceType","resourceId","operation","source","sourceVersion","status","grantFingerprint","decisionFingerprint","requestFingerprint","policyFingerprint","scopeFingerprint","conflictFingerprint","conflictFree","issuedAtMs","observedAtMs","expiresAtMs","revocationStatus","revocationSequence","revocationObservedAtMs","delegationStatus"];
const SCOPE=["decisionId","requestId","subjectId","tenantId","principalId","authorityFor","role","resourceType","resourceId","operation","purpose","scopeFingerprint","excludedPrincipalIds"];
const ID=/^[A-Za-z0-9._:\\-_]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const ROLES=new Set(["privacy_officer","legal_reviewer"]);
const RIGHTS=new Set(["access","portability","rectification","erasure","restriction","objection"]);
const OUTCOMES=new Set(["grant","partial_grant","deny","clarify","defer"]);
const SOURCES=new Set(["iam_authority_snapshot","legal_acl_snapshot"]);
const OPERATIONS=new Set(["prepare_decision_proposal","approve_decision_proposal","legal_review_decision_proposal"]);
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
function safeArray(v,max,min=0){try{if(!Array.isArray(v)||Object.getPrototypeOf(v)!==Array.prototype||v.length<min||v.length>max||Reflect.ownKeys(v).length!==v.length+1)return false;for(let n=0;n<v.length;n++){const d=Object.getOwnPropertyDescriptor(v,String(n));if(!d||!Object.hasOwn(d,"value")||!d.enumerable)return false}return true}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);
const hash=v=>typeof v==="string"&&HASH.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {request:r,decision:d,authority:a,scope:s,nowMs}=x;
 if(!exact(r,REQUEST)||!exact(d,DECISION)||!exact(a,AUTHORITY)||!exact(s,SCOPE)||!safeArray(s.excludedPrincipalIds,8))return blocked("SHAPE_INVALID");
 const ids=[r.requestId,r.subjectId,r.tenantId,r.actorId,r.verifierId,r.rightType,r.status,r.purpose,d.decisionId,d.requestId,d.subjectId,d.tenantId,d.decisionMakerId,d.decisionMakerRole,d.rightType,d.outcome,d.status,a.authorityId,a.principalId,a.tenantId,a.role,a.resourceType,a.resourceId,a.operation,a.source,a.sourceVersion,a.status,a.revocationStatus,a.delegationStatus,s.decisionId,s.requestId,s.subjectId,s.tenantId,s.principalId,s.authorityFor,s.role,s.resourceType,s.resourceId,s.operation,s.purpose,...s.excludedPrincipalIds];
 const hashes=[r.requestFingerprint,r.policyFingerprint,d.decisionFingerprint,d.policyFingerprint,a.grantFingerprint,a.decisionFingerprint,a.requestFingerprint,a.policyFingerprint,a.scopeFingerprint,a.conflictFingerprint];
 const times=[r.deadlineAtMs,d.proposedAtMs,d.expiresAtMs,a.issuedAtMs,a.observedAtMs,a.expiresAtMs,a.revocationSequence,a.revocationObservedAtMs,nowMs];
 if(!ids.every(id)||!hashes.every(hash)||!times.every(time)||typeof d.legalReviewRequired!=="boolean"||typeof a.conflictFree!=="boolean")return blocked("IDENTITY_TIME_OR_FINGERPRINT_INVALID");
 if(r.status!=="review_pending"||r.purpose!=="creator_data_rights_request_preflight"||!RIGHTS.has(r.rightType)||r.deadlineAtMs<=nowMs)return blocked("REQUEST_SCOPE_INVALID");
 if(d.status!=="prepared"||d.requestId!==r.requestId||d.subjectId!==r.subjectId||d.tenantId!==r.tenantId||d.rightType!==r.rightType||d.policyFingerprint!==r.policyFingerprint||!OUTCOMES.has(d.outcome)||d.proposedAtMs>nowMs||d.expiresAtMs<=nowMs||d.expiresAtMs>r.deadlineAtMs||d.expiresAtMs-d.proposedAtMs>15*60*1000||!ROLES.has(d.decisionMakerRole)||!Number.isInteger(d.approvalsRequired)||d.approvalsRequired<1||d.approvalsRequired>2)return blocked("DECISION_BINDING_OR_WINDOW_INVALID");
 const quorumRequired=r.rightType==="erasure"||d.outcome==="deny"||d.legalReviewRequired;
 if(quorumRequired&&(d.legalReviewRequired!==true||d.approvalsRequired!==2)||!quorumRequired&&d.approvalsRequired!==1)return blocked("DECISION_QUORUM_POLICY_INVALID");
 const expectedOperation=s.authorityFor==="decision_maker"?"prepare_decision_proposal":s.authorityFor==="approver"?(s.role==="legal_reviewer"?"legal_review_decision_proposal":"approve_decision_proposal"):null;
 if(!expectedOperation||s.principalId!==a.principalId||s.role!==a.role||s.resourceType!=="rights_decision"||s.resourceId!==d.decisionId||s.decisionId!==d.decisionId||s.requestId!==r.requestId||s.subjectId!==r.subjectId||s.tenantId!==r.tenantId||s.purpose!=="creator_data_rights_authority_snapshot_preflight"||s.operation!==expectedOperation||a.operation!==expectedOperation)return blocked("AUTHORITY_SCOPE_MISMATCH");
 if(a.resourceType!=="rights_decision"||a.resourceId!==d.decisionId||a.decisionFingerprint!==d.decisionFingerprint||a.requestFingerprint!==r.requestFingerprint||a.policyFingerprint!==r.policyFingerprint||a.tenantId!==r.tenantId||!ROLES.has(a.role)||!SOURCES.has(a.source)||a.sourceVersion!=="v1"||a.status!=="active"||a.revocationStatus!=="not_revoked"||a.delegationStatus!=="none"||a.conflictFree!==true||a.scopeFingerprint!==s.scopeFingerprint)return blocked("AUTHORITY_SNAPSHOT_INVALID");
 if(s.authorityFor==="decision_maker"&&(a.principalId!==d.decisionMakerId||a.role!==d.decisionMakerRole)||s.authorityFor==="approver"&&a.principalId===d.decisionMakerId)return blocked("PRINCIPAL_SEPARATION_INVALID");
 if([r.subjectId,r.actorId,r.verifierId].includes(a.principalId)||s.excludedPrincipalIds.includes(a.principalId)||new Set(s.excludedPrincipalIds).size!==s.excludedPrincipalIds.length)return blocked("PRINCIPAL_CONFLICT_INVALID");
 if(a.issuedAtMs>d.proposedAtMs||a.issuedAtMs>a.observedAtMs||a.observedAtMs>nowMs||nowMs-a.observedAtMs>5*60*1000||a.expiresAtMs<=nowMs||a.expiresAtMs>d.expiresAtMs||a.expiresAtMs-a.issuedAtMs>8*60*60*1000||a.revocationObservedAtMs>a.observedAtMs||a.revocationObservedAtMs>nowMs||nowMs-a.revocationObservedAtMs>5*60*1000)return blocked("AUTHORITY_FRESHNESS_OR_WINDOW_INVALID");
 if(a.revocationSequence<0||!Number.isSafeInteger(a.revocationSequence)||!hash(a.scopeFingerprint)||!hash(a.grantFingerprint))return blocked("AUTHORITY_PROVENANCE_INVALID");
 return {outcome:"authority_snapshot_preflight_valid",preflightValid:true,authoritySnapshotValid:true,authoritySourceVerified:false,authorityAuthenticated:false,revocationChecked:false,decisionAuthorized:false,approvalAccepted:false,decisionFinalized:false,rightsFulfilled:false,dataExported:false,dataChanged:false,dataDeleted:false,auditWritten:false,notificationSent:false,paymentAuthorized:false,executionAllowed:false};
}
export function creatorDataRightsAuthoritySnapshotPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
