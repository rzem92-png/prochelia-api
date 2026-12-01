/** Approval freshness/revocation snapshot preflight. Revocation claims are untrusted; no authority granted. */
const INPUT=["scope","approvals","policy","nowMs"],SCOPE=["tenantId","eventId","consumer","purpose"],POLICY=["policyFingerprint","maxAgeMs","requiredQuorum","requesterId"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;const HASH=/^[a-f0-9]{64}$/;const blocked=code=>({outcome:"blocked",code,approvalSnapshotCandidate:false,revocationVerified:false,authorityGranted:false,mutationPerformed:false,retryScheduled:false,executionAllowed:false});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v),tm=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(x){if(!exact(x,INPUT))return blocked("INPUT_SHAPE");const {scope:s,approvals:a,policy:p,nowMs}=x;if(!exact(s,SCOPE)||!exact(p,POLICY)||!Array.isArray(a)||a.length>20)return blocked("SHAPE_INVALID");
 if(![s.tenantId,s.eventId,s.consumer,s.purpose,p.requesterId].every(id)||!HASH.test(p.policyFingerprint)||!tm(nowMs)||!Number.isInteger(p.maxAgeMs)||p.maxAgeMs<60000||p.maxAgeMs>3600000||!Number.isInteger(p.requiredQuorum)||p.requiredQuorum<2||p.requiredQuorum>5)return blocked("VALUE_INVALID");
 if(s.purpose!=="creator_data_rights_outbox_approval_freshness_revocation_preflight")return blocked("PURPOSE_INVALID");
 const seen=new Set();for(const v of a){if(!exact(v,["approvalId","reviewerId","policyFingerprint","approvedAtMs","expiresAtMs","revoked","revocationCheckedAtMs"])||!id(v.approvalId)||!id(v.reviewerId)||!HASH.test(v.policyFingerprint)||!tm(v.approvedAtMs)||!tm(v.expiresAtMs)||typeof v.revoked!=="boolean"||!tm(v.revocationCheckedAtMs))return blocked("APPROVAL_SHAPE_INVALID");
 if(v.policyFingerprint!==p.policyFingerprint||v.reviewerId===p.requesterId||seen.has(v.reviewerId))return blocked("APPROVAL_BINDING_INVALID");seen.add(v.reviewerId);
 if(v.revoked)return blocked("APPROVAL_REVOKED");if(v.approvedAtMs>nowMs+30000||v.expiresAtMs<=nowMs||v.expiresAtMs<=v.approvedAtMs||v.expiresAtMs-v.approvedAtMs>p.maxAgeMs||nowMs-v.approvedAtMs>p.maxAgeMs||v.revocationCheckedAtMs>nowMs+30000||nowMs-v.revocationCheckedAtMs>60000)return blocked("APPROVAL_STALE");
 }
 if(seen.size<p.requiredQuorum)return blocked("QUORUM_NOT_MET");
 return {outcome:"approval_freshness_candidate",scopeBound:true,policyBound:true,uniqueReviewerCount:seen.size,requiredQuorum:p.requiredQuorum,approvalSnapshotCandidate:true,revocationVerified:false,revocationClaimAccepted:true,authorityGranted:false,mutationPerformed:false,retryScheduled:false,executionAllowed:false};
}
export function creatorDataRightsOutboxApprovalFreshnessRevocationPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
