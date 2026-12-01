/** CB-007 human review assignment metadata preflight; no review/fulfilment. */
const INPUT=["request","identity","policy","assignment","reviewer","scope","nowMs"];
const REQUEST=["requestId","subjectId","tenantId","actorId","verifierId","rightType","status","requestFingerprint","identityProofFingerprint","policyId","policyFingerprint","jurisdiction","receivedAtMs","deadlineAtMs","inventorySummaryFingerprint","inventoryCount","reviewRequired","policyVersion"];
const IDENTITY=["subjectId","tenantId","actorId","verifierId","verificationStatus","proofFingerprint","verifiedAtMs","expiresAtMs","representativeAuthorized","representativeFingerprint","conflictFree"];
const POLICY=["policyId","version","fingerprint","jurisdiction","active","reviewRequired","expiresAtMs"];
const ASSIGNMENT=["assignmentId","requestId","subjectId","tenantId","actorId","reviewerId","reviewerRole","status","assignmentFingerprint","requestFingerprint","policyFingerprint","identityProofFingerprint","inventorySummaryFingerprint","inventoryCount","rightType","deadlineAtMs","assignedAtMs","expiresAtMs","conflictFingerprint","conflictFree"];
const REVIEWER=["reviewerId","userId","tenantId","role","status","authorizationFingerprint","authorizationExpiresAtMs","conflictFree"];
const SCOPE=["assignmentId","requestId","subjectId","tenantId","purpose"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const RIGHTS=new Set(["access","portability","rectification","erasure","restriction","objection"]);
const ROLES=new Set(["data_rights_reviewer","privacy_officer"]);
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const hash=v=>typeof v==="string"&&HASH.test(v);
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {request:r,identity:i,policy:p,assignment:a,reviewer:v,scope:s,nowMs}=x;
 if(!exact(r,REQUEST)||!exact(i,IDENTITY)||!exact(p,POLICY)||!exact(a,ASSIGNMENT)||!exact(v,REVIEWER)||!exact(s,SCOPE))return blocked("SHAPE_INVALID");
 const ids=[r.requestId,r.subjectId,r.tenantId,r.actorId,r.verifierId,r.rightType,r.status,r.jurisdiction,r.policyVersion,i.subjectId,i.tenantId,i.actorId,i.verifierId,i.verificationStatus,p.policyId,p.version,p.jurisdiction,a.assignmentId,a.requestId,a.subjectId,a.tenantId,a.actorId,a.reviewerId,a.reviewerRole,a.status,a.rightType,v.reviewerId,v.userId,v.tenantId,v.role,v.status,s.assignmentId,s.requestId,s.subjectId,s.tenantId,s.purpose];
 const hashes=[r.requestFingerprint,r.identityProofFingerprint,r.policyFingerprint,r.inventorySummaryFingerprint,i.proofFingerprint,p.fingerprint,a.assignmentFingerprint,a.requestFingerprint,a.policyFingerprint,a.identityProofFingerprint,a.inventorySummaryFingerprint,a.conflictFingerprint,v.authorizationFingerprint];
 const times=[r.receivedAtMs,r.deadlineAtMs,r.inventoryCount,i.verifiedAtMs,i.expiresAtMs,p.expiresAtMs,a.deadlineAtMs,a.assignedAtMs,a.expiresAtMs,v.authorizationExpiresAtMs,nowMs];
 if(!ids.every(id)||!hashes.every(hash)||!times.every(time))return blocked("IDENTITY_TIME_OR_FINGERPRINT_INVALID");
 if(!RIGHTS.has(r.rightType)||r.status!=="review_pending"||r.reviewRequired!==true||r.receivedAtMs>nowMs||r.deadlineAtMs<=nowMs||r.deadlineAtMs<=r.receivedAtMs||r.inventoryCount>50)return blocked("REQUEST_NOT_REVIEWABLE_OR_EXPIRED");
 if(i.subjectId!==r.subjectId||i.tenantId!==r.tenantId||i.actorId!==r.actorId||i.verifierId!==r.verifierId||i.verificationStatus!=="verified"||i.proofFingerprint!==r.identityProofFingerprint||i.verifiedAtMs>nowMs||i.expiresAtMs<=nowMs||i.conflictFree!==true||(i.representativeAuthorized===true&&!hash(i.representativeFingerprint))||(i.representativeAuthorized===false&&i.representativeFingerprint!==null))return blocked("IDENTITY_SNAPSHOT_INVALID");
 if(p.policyId!==r.policyId||p.version!==r.policyVersion||p.fingerprint!==r.policyFingerprint||p.jurisdiction!==r.jurisdiction||p.active!==true||p.reviewRequired!==true||p.expiresAtMs<=nowMs)return blocked("POLICY_SNAPSHOT_INVALID");
 if(a.status!=="assigned"||a.requestId!==r.requestId||a.subjectId!==r.subjectId||a.tenantId!==r.tenantId||a.actorId!==r.actorId||a.requestFingerprint!==r.requestFingerprint||a.policyFingerprint!==r.policyFingerprint||a.identityProofFingerprint!==r.identityProofFingerprint||a.inventorySummaryFingerprint!==r.inventorySummaryFingerprint||a.inventoryCount!==r.inventoryCount||a.rightType!==r.rightType||a.deadlineAtMs!==r.deadlineAtMs||a.assignedAtMs>nowMs||a.assignedAtMs<r.receivedAtMs||a.expiresAtMs<=nowMs||a.expiresAtMs>a.deadlineAtMs||a.conflictFree!==true)return blocked("ASSIGNMENT_BINDING_OR_WINDOW_INVALID");
 if(v.status!=="active"||!ROLES.has(v.role)||v.role!==a.reviewerRole||v.reviewerId!==a.reviewerId||v.userId!==v.reviewerId||v.tenantId!==r.tenantId||v.authorizationExpiresAtMs<=nowMs||v.conflictFree!==true||[r.subjectId,r.actorId,r.verifierId].includes(v.reviewerId))return blocked("REVIEWER_AUTHORIZATION_OR_SEPARATION_INVALID");
 if(s.assignmentId!==a.assignmentId||s.requestId!==r.requestId||s.subjectId!==r.subjectId||s.tenantId!==r.tenantId||s.purpose!=="creator_data_rights_review_assignment_preflight")return blocked("SCOPE_MISMATCH");
 return {outcome:"creator_data_rights_review_assignment_preflight_valid",preflightValid:true,assignmentId:a.assignmentId,reviewerAssigned:true,assignmentAuthorityVerified:false,conflictsVerified:false,reviewStarted:false,reviewCompleted:false,rightsDecisionMade:false,rightsFulfilled:false,dataExported:false,dataChanged:false,dataDeleted:false,auditWritten:false,notificationSent:false,executionAllowed:false};
}
export function creatorDataRightsReviewAssignmentPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
