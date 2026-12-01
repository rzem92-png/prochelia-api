/** Pure retention review eligibility preflight. Does not perform disposition or deletion. */
const INPUT=["scope","retentionSnapshot","nowMs"];
const SCOPE=["tenantId","requestId","decisionId","purpose"];
const SNAP=["tenantId","requestId","decisionId","recordId","status","reviewedAtMs","reviewDueAtMs","expiresAtMs","policyVersion"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;const time=v=>Number.isSafeInteger(v)&&v>=0;const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);
function evaluate(x){if(!exact(x,INPUT))return blocked("INPUT_SHAPE");const {scope:s,retentionSnapshot:r,nowMs}=x;if(!exact(s,SCOPE)||!exact(r,SNAP))return blocked("SHAPE_INVALID");
 if(![s.tenantId,s.requestId,s.decisionId,s.purpose,r.tenantId,r.requestId,r.decisionId,r.recordId,r.policyVersion].every(id)||![r.reviewedAtMs,r.reviewDueAtMs,r.expiresAtMs,nowMs].every(time))return blocked("VALUE_INVALID");
 if(s.purpose!=="creator_data_rights_retention_review_preflight")return blocked("PURPOSE_INVALID");
 if(!["active","review_due","expired","disposition_pending"].includes(r.status))return blocked("STATUS_INVALID");
 if(s.tenantId!==r.tenantId||s.requestId!==r.requestId||s.decisionId!==r.decisionId)return blocked("SCOPE_BINDING_INVALID");
 if(r.reviewedAtMs>nowMs||r.reviewDueAtMs<r.reviewedAtMs||r.expiresAtMs<r.reviewedAtMs)return blocked("TIME_INVALID");
 if(r.status==="expired"||r.status==="disposition_pending"||r.expiresAtMs<=nowMs||r.reviewDueAtMs<nowMs||r.status==="review_due")return {outcome:"retention_review_candidate",preflightValid:false,reviewRequired:true,dispositionPerformed:false,recordDeleted:false,disclosureAllowed:false,executionAllowed:false,code:"RETENTION_REVIEW_REQUIRED"};
 return {outcome:"retention_current_candidate",preflightValid:true,scopeBound:true,status:r.status,policyVersion:r.policyVersion,policyAuthenticityVerified:false,storageVerified:false,reviewRequired:false,dispositionPerformed:false,recordDeleted:false,disclosureAllowed:false,executionAllowed:false};
}
export function creatorDataRightsRetentionReviewPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
