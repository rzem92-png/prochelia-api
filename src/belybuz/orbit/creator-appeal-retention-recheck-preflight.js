/** BELYBUZ ORBIT retention disposition recheck preflight; no disposition execution. */
const INPUT=["preflight","current","scope","nowMs"];
const PRE=["appealId","creatorId","tenantId","appealVersion","decisionFingerprint","appealStatus","policyId","policyVersion","policyFingerprint","retentionClass","requestId","requestFingerprint","disposition","reasonCode","proposedAtMs","holdStatus","holdFingerprint","holdSourceRecordId","holdSourceVersion","holdSourceFingerprint","holdCheckedAtMs","holdExpiresAtMs"];
const CURRENT=["appealId","creatorId","tenantId","appealVersion","decisionFingerprint","appealStatus","policyId","policyVersion","policyFingerprint","retentionClass","policyActive","requestId","requestFingerprint","disposition","reasonCode","observedAtMs","holdStatus","holdFingerprint","holdSourceRecordId","holdSourceVersion","holdSourceFingerprint","holdCheckedAtMs","holdExpiresAtMs"];
const SCOPE=["appealId","creatorId","tenantId","requestActorId","purpose"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const MODES=new Set(["delete","pseudonymize"]);
const REASONS=new Set(["retention_expired","verified_subject_request","approved_policy_disposition"]);
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const hash=v=>typeof v==="string"&&HASH.test(v);
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {preflight:p,current:c,scope:s,nowMs}=x;
 if(!exact(p,PRE)||!exact(c,CURRENT)||!exact(s,SCOPE))return blocked("SHAPE_INVALID");
 const ids=[p.appealId,p.creatorId,p.tenantId,p.appealVersion,p.policyId,p.policyVersion,p.retentionClass,p.requestId,p.disposition,p.reasonCode,p.holdStatus,p.holdSourceRecordId,p.holdSourceVersion,c.appealId,c.creatorId,c.tenantId,c.appealVersion,c.policyId,c.policyVersion,c.retentionClass,c.requestId,c.disposition,c.reasonCode,c.holdStatus,c.holdSourceRecordId,c.holdSourceVersion,s.appealId,s.creatorId,s.tenantId,s.requestActorId];
 const hashes=[p.decisionFingerprint,p.policyFingerprint,p.requestFingerprint,p.holdFingerprint,p.holdSourceFingerprint,c.decisionFingerprint,c.policyFingerprint,c.requestFingerprint,c.holdFingerprint,c.holdSourceFingerprint];
 const times=[p.proposedAtMs,p.holdCheckedAtMs,p.holdExpiresAtMs,c.observedAtMs,c.holdCheckedAtMs,c.holdExpiresAtMs,nowMs];
 if(!ids.every(id)||!hashes.every(hash)||!times.every(time))return blocked("IDENTITY_TIME_OR_FINGERPRINT_INVALID");
 if(p.appealStatus!=="closed"||c.appealStatus!=="closed")return blocked("APPEAL_NOT_FINAL");
 if(p.holdStatus!=="none"||c.holdStatus!=="none")return blocked("LEGAL_HOLD_PRESENT");
 if(p.proposedAtMs>nowMs||nowMs-p.proposedAtMs>5*60*1000||p.holdCheckedAtMs>p.proposedAtMs||p.holdExpiresAtMs<=nowMs||p.holdExpiresAtMs-p.holdCheckedAtMs>60*60*1000)return blocked("PREFLIGHT_SNAPSHOT_EXPIRED");
 if(c.holdCheckedAtMs>c.observedAtMs||c.observedAtMs>nowMs||c.holdExpiresAtMs<=nowMs||c.holdExpiresAtMs-c.holdCheckedAtMs>60*60*1000||nowMs-c.holdCheckedAtMs>5*60*1000||nowMs-c.observedAtMs>5*60*1000)return blocked("CURRENT_SNAPSHOT_STALE_OR_INVALID");
 if(p.appealId!==c.appealId||p.creatorId!==c.creatorId||p.tenantId!==c.tenantId||p.appealVersion!==c.appealVersion||p.decisionFingerprint!==c.decisionFingerprint)return blocked("DECISION_OR_SCOPE_CHANGED");
 if(!["appeal_standard","appeal_sensitive"].includes(p.retentionClass)||p.policyId!==c.policyId||p.policyVersion!==c.policyVersion||p.policyFingerprint!==c.policyFingerprint||c.policyActive!==true||p.retentionClass!==c.retentionClass)return blocked("RETENTION_POLICY_CHANGED");
 if(p.requestId!==c.requestId||p.requestFingerprint!==c.requestFingerprint||p.disposition!==c.disposition||p.reasonCode!==c.reasonCode||!MODES.has(p.disposition)||!REASONS.has(p.reasonCode))return blocked("DISPOSITION_REQUEST_CHANGED");
 if(p.holdFingerprint!==c.holdFingerprint||p.holdSourceRecordId!==c.holdSourceRecordId||p.holdSourceVersion!==c.holdSourceVersion||p.holdSourceFingerprint!==c.holdSourceFingerprint||c.holdCheckedAtMs<=p.holdCheckedAtMs||c.holdCheckedAtMs<=p.proposedAtMs||c.holdExpiresAtMs>p.holdExpiresAtMs+60*60*1000)return blocked("HOLD_SNAPSHOT_CHANGED");
 if(s.appealId!==p.appealId||s.creatorId!==p.creatorId||s.tenantId!==p.tenantId||s.purpose!=="creator_appeal_retention_recheck_preflight")return blocked("SCOPE_MISMATCH");
 return {outcome:"appeal_retention_recheck_preflight_valid",preflightValid:true,recheckPreflightValid:true,recheckComplete:false,legalHoldVerified:false,retentionPolicyVerified:false,dispositionAuthorized:false,deletionAllowed:false,pseudonymizationAllowed:false,dataDeleted:false,dataChanged:false,auditWritten:false,paymentAuthorized:false,executionAllowed:false};
}
export function creatorAppealRetentionRecheckPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
