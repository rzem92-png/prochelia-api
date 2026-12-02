/** Reviewer authority policy candidate gate; identities/roles are not authenticated. */
const INPUT=["scope","reviewer","policy","nowMs"],SCOPE=["tenantId","eventId","consumer","purpose"],REVIEWER=["reviewerId","tenantId","consumer","role","active","mfa","issuedAtMs","expiresAtMs","credentialFingerprint"],POLICY=["policyVersion","resourceAction","requiredRole","separationOfDuties","minimumMfa","reviewedAtMs","requesterId"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;const HASH=/^[a-f0-9]{64}$/;const ROLES=["rights_reviewer","rights_supervisor","compliance_officer"];const blocked=code=>({outcome:"blocked",code,authorityCandidate:false,identityVerified:false,roleVerified:false,mutationPerformed:false,dispatchAttempted:false,executionAllowed:false});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v),tm=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(x){if(!exact(x,INPUT))return blocked("INPUT_SHAPE");const {scope:s,reviewer:r,policy:p,nowMs}=x;if(!exact(s,SCOPE)||!exact(r,REVIEWER)||!exact(p,POLICY))return blocked("SHAPE_INVALID");
 if(![s.tenantId,s.eventId,s.consumer,s.purpose,r.reviewerId,r.tenantId,r.consumer,p.policyVersion,p.resourceAction,p.requiredRole,p.requesterId].every(id)||!tm(nowMs)||!tm(r.issuedAtMs)||!tm(r.expiresAtMs)||!tm(p.reviewedAtMs)||!HASH.test(r.credentialFingerprint)||typeof r.active!=="boolean"||typeof r.mfa!=="boolean"||typeof p.separationOfDuties!=="boolean"||typeof p.minimumMfa!=="boolean")return blocked("VALUE_INVALID");
 if(s.purpose!=="creator_data_rights_outbox_reviewer_authority_policy_preflight")return blocked("PURPOSE_INVALID");
 if(r.tenantId!==s.tenantId||r.consumer!==s.consumer)return blocked("SCOPE_BINDING_INVALID");
 if(!r.active)return blocked("REVIEWER_INACTIVE");if(r.expiresAtMs<=nowMs||r.issuedAtMs>nowMs+30000||r.expiresAtMs-r.issuedAtMs>86400000||p.reviewedAtMs<r.issuedAtMs||p.reviewedAtMs>r.expiresAtMs||p.reviewedAtMs>nowMs+30000)return blocked("CREDENTIAL_TIME_INVALID");
 if(!ROLES.includes(r.role)||r.role!==p.requiredRole)return blocked("ROLE_POLICY_INVALID");
 if(p.resourceAction!=="manual_retry_review"||p.separationOfDuties!==true)return blocked("POLICY_INVALID");
 if(p.minimumMfa&&!r.mfa)return blocked("MFA_REQUIRED");
 if(r.reviewerId===p.requesterId)return blocked("REVIEWER_CONFLICT");
 return {outcome:"reviewer_authority_candidate",tenantBound:true,consumerBound:true,roleAllowlisted:true,credentialShapeValidated:true,activeClaimAccepted:true,mfaClaimAccepted:r.mfa,authorityCandidate:true,identityVerified:false,roleVerified:false,externalCredentialVerified:false,mutationPerformed:false,dispatchAttempted:false,executionAllowed:false};
}
export function creatorDataRightsOutboxReviewerAuthorityPolicyPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
