/** BELYBUZ catalogue launch eligibility preflight. Pure, non-authorizing. */
const INPUT=["scope","catalogueSnapshot","identitySnapshot","entitlementSnapshot","releaseEvidence","maxIdentityAgeMs","maxEntitlementAgeMs","maxEvidenceAgeMs","nowMs"];
const SCOPE=["actorId","tenantId","toolId","purpose"];
const CATALOGUE=["toolId","version","status","visibility","risk","ownerTenantId","fingerprint","updatedAtMs"];
const IDENTITY=["actorId","tenantId","authenticationStatus","issuedAtMs","expiresAtMs","revocationCheckedAtMs","fingerprint"];
const ENTITLEMENT=["actorId","tenantId","toolId","entitlementId","status","issuedAtMs","expiresAtMs","revocationCheckedAtMs","fingerprint"];
const EVIDENCE=["toolId","version","catalogueFingerprint","testsFingerprint","securityReviewFingerprint","stagingFingerprint","approvalFingerprint","testsStatus","securityReviewStatus","stagingStatus","approvalStatus","approverId","reviewerId","secondApproverId","issuedAtMs","expiresAtMs"];
const STATUSES=new Set(["idea","spec","prototype","development","tests","security_review","staging","available","iteration","retired"]);
const RISKS=new Set(["low","medium","high","critical"]);
const ID=/^[A-Za-z0-9._:-]{1,128}$/;const HASH=/^[a-f0-9]{64}$/;
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);const hash=v=>typeof v==="string"&&HASH.test(v);const time=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {scope:s,catalogueSnapshot:c,identitySnapshot:i,entitlementSnapshot:e,releaseEvidence:r,maxIdentityAgeMs,maxEntitlementAgeMs,maxEvidenceAgeMs,nowMs}=x;
 if(!exact(s,SCOPE)||!exact(c,CATALOGUE)||!exact(i,IDENTITY)||!exact(e,ENTITLEMENT)||!exact(r,EVIDENCE))return blocked("SHAPE_INVALID");
 if(![s.actorId,s.tenantId,s.toolId,c.toolId,c.version,i.actorId,i.tenantId,e.actorId,e.tenantId,e.toolId,e.entitlementId,r.toolId,r.version,r.approverId,r.reviewerId].every(id)||![c.fingerprint,i.fingerprint,e.fingerprint,r.catalogueFingerprint,r.testsFingerprint,r.securityReviewFingerprint,r.stagingFingerprint,r.approvalFingerprint].every(hash)||![c.updatedAtMs,i.issuedAtMs,i.expiresAtMs,i.revocationCheckedAtMs,e.issuedAtMs,e.expiresAtMs,e.revocationCheckedAtMs,r.issuedAtMs,r.expiresAtMs,maxIdentityAgeMs,maxEntitlementAgeMs,maxEvidenceAgeMs,nowMs].every(time)||maxIdentityAgeMs<1||maxIdentityAgeMs>300000||maxEntitlementAgeMs<1||maxEntitlementAgeMs>300000||maxEvidenceAgeMs<1||maxEvidenceAgeMs>86400000)return blocked("VALUE_INVALID");
 if(c.ownerTenantId!==null&&!id(c.ownerTenantId))return blocked("CATALOGUE_OWNER_INVALID");
 if(!STATUSES.has(c.status)||!RISKS.has(c.risk)||!["public","tenant","private","internal"].includes(c.visibility))return blocked("CATALOGUE_POLICY_INVALID");
 if(s.purpose!=="belybuz_tool_launch_eligibility_preflight")return blocked("PURPOSE_INVALID");
 if(c.status==="retired")return blocked("TOOL_RETIRED");
 if(c.status!=="available")return blocked("TOOL_NOT_AVAILABLE");
 if(c.visibility==="private"||c.visibility==="internal")return blocked("VISIBILITY_NOT_ELIGIBLE");
 if(c.visibility==="tenant"&&c.ownerTenantId!==s.tenantId)return blocked("TENANT_VISIBILITY_SCOPE_INVALID");
 if(c.updatedAtMs>nowMs)return blocked("CATALOGUE_TIME_INVALID");
 if(c.toolId!==s.toolId||i.actorId!==s.actorId||i.tenantId!==s.tenantId||e.actorId!==s.actorId||e.tenantId!==s.tenantId||e.toolId!==s.toolId)return blocked("SCOPE_BINDING_INVALID");
 if(i.authenticationStatus!=="authenticated"||i.expiresAtMs<=nowMs||i.issuedAtMs>nowMs||i.revocationCheckedAtMs>nowMs||i.revocationCheckedAtMs<i.issuedAtMs||nowMs-i.issuedAtMs>maxIdentityAgeMs||nowMs-i.revocationCheckedAtMs>maxIdentityAgeMs)return blocked("IDENTITY_SNAPSHOT_STALE");
 if(e.status!=="active"||e.expiresAtMs<=nowMs||e.issuedAtMs>nowMs||e.revocationCheckedAtMs>nowMs||e.revocationCheckedAtMs<e.issuedAtMs||nowMs-e.issuedAtMs>maxEntitlementAgeMs||nowMs-e.revocationCheckedAtMs>maxEntitlementAgeMs)return blocked("ENTITLEMENT_STALE_OR_INVALID");
 if(r.toolId!==c.toolId||r.version!==c.version||r.catalogueFingerprint!==c.fingerprint)return blocked("RELEASE_EVIDENCE_BINDING_INVALID");
 if(r.testsStatus!=="passed"||r.securityReviewStatus!=="approved"||r.stagingStatus!=="passed"||r.approvalStatus!=="approved")return blocked("RELEASE_EVIDENCE_INCOMPLETE");
 if(r.issuedAtMs<c.updatedAtMs||r.issuedAtMs>nowMs||r.expiresAtMs<=nowMs||r.expiresAtMs<=r.issuedAtMs||nowMs-r.issuedAtMs>maxEvidenceAgeMs)return blocked("RELEASE_EVIDENCE_STALE");
 if(r.approverId===r.reviewerId||r.approverId===s.actorId||r.reviewerId===s.actorId)return blocked("RELEASE_REVIEW_INDEPENDENCE_INVALID");
 if(c.risk==="high"||c.risk==="critical"){if(!id(r.secondApproverId)||r.secondApproverId===r.approverId||r.secondApproverId===r.reviewerId||r.secondApproverId===s.actorId)return blocked("HIGH_RISK_SECOND_APPROVAL_REQUIRED")}else if(r.secondApproverId!==null)return blocked("UNEXPECTED_SECOND_APPROVER");
 return {outcome:"launch_review_candidate",preflightValid:true,toolScopeBound:true,catalogueStatusChecked:true,visibilityChecked:true,identitySnapshotFreshByProvidedClock:true,entitlementSnapshotFreshByProvidedClock:true,releaseEvidenceBound:true,releaseStatusesChecked:true,independentReviewersChecked:true,highRiskQuorumChecked:true,catalogueAuthenticityVerified:false,identityAuthenticityVerified:false,entitlementAuthoritativelyVerified:false,liveRevocationChecked:false,releaseEvidenceAuthenticityVerified:false,availableStatusAuthoritativelyVerified:false,launchReviewCandidate:true,launchAllowed:false,launchPerformed:false,sideEffectPerformed:false,executionAllowed:false};
}
export function belybuzToolLaunchEligibilityPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
