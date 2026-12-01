/** Pure retention/legal-hold gate candidate for replay-result access. No authority or effects. */
const INPUT=["scope","retentionSnapshot","legalHoldSnapshot","nowMs"];
const SCOPE=["tenantId","requestId","decisionId","purpose"];
const RET=["tenantId","requestId","decisionId","recordId","retentionStatus","reviewedAtMs","nextReviewAtMs","expiresAtMs","policyVersion"];
const HOLD=["tenantId","requestId","decisionId","recordId","status","checkedAtMs","sourceVersion"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;const TIME=v=>Number.isSafeInteger(v)&&v>=0;
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);
function evaluate(x){if(!exact(x,INPUT))return blocked("INPUT_SHAPE");const {scope:s,retentionSnapshot:r,legalHoldSnapshot:h,nowMs}=x;
 if(!exact(s,SCOPE)||!exact(r,RET)||!exact(h,HOLD))return blocked("SHAPE_INVALID");
 if(![s.tenantId,s.requestId,s.decisionId,s.purpose,r.tenantId,r.requestId,r.decisionId,r.recordId,r.policyVersion,h.tenantId,h.requestId,h.decisionId,h.recordId,h.sourceVersion].every(id)||![r.reviewedAtMs,r.nextReviewAtMs,r.expiresAtMs,h.checkedAtMs,nowMs].every(TIME))return blocked("VALUE_INVALID");
 if(s.purpose!=="creator_data_rights_replay_retention_hold_preflight")return blocked("PURPOSE_INVALID");
 if(!["active","review_due","expired","disposition_pending"].includes(r.retentionStatus)||!["clear","active","unknown"].includes(h.status))return blocked("STATUS_INVALID");
 if([s.tenantId,s.requestId,s.decisionId].some((v,i)=>v!==[r.tenantId,r.requestId,r.decisionId][i])||[s.tenantId,s.requestId,s.decisionId].some((v,i)=>v!==[h.tenantId,h.requestId,h.decisionId][i])||r.recordId!==h.recordId)return blocked("SCOPE_BINDING_INVALID");
 if(r.reviewedAtMs>nowMs||r.nextReviewAtMs<r.reviewedAtMs||r.expiresAtMs<r.reviewedAtMs||h.checkedAtMs>nowMs)return blocked("SNAPSHOT_TIME_INVALID");
 if(h.status!=="clear")return {outcome:"blocked",code:h.status==="active"?"LEGAL_HOLD_ACTIVE":"LEGAL_HOLD_UNKNOWN",holdBlocks:true,retentionDispositionPerformed:false,recordDeleted:false,disclosureAllowed:false,executionAllowed:false};
 if(r.retentionStatus==="expired"||r.retentionStatus==="disposition_pending"||r.expiresAtMs<=nowMs||r.nextReviewAtMs<nowMs)return {outcome:"retention_review_candidate",preflightValid:false,retentionReviewRequired:true,retentionDispositionPerformed:false,recordDeleted:false,disclosureAllowed:false,executionAllowed:false,code:"RETENTION_REVIEW_REQUIRED"};
 return {outcome:"retention_hold_clear_candidate",preflightValid:true,scopeBound:true,holdSnapshotStatus:"clear",retentionSnapshotStatus:r.retentionStatus,policyVersion:r.policyVersion,retentionPolicyAuthenticityVerified:false,legalHoldAuthenticityVerified:false,storageVerified:false,retentionDispositionPerformed:false,recordDeleted:false,disclosureAllowed:false,executionAllowed:false};
}
export function creatorDataRightsReplayRetentionHoldPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
