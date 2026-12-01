/** BELYBUZ ORBIT appeal retention/disposition preflight; no deletion or mutation. */
const INPUT=["appeal","policy","hold","request","scope","nowMs"];
const APPEAL=["appealId","creatorId","tenantId","status","closedAtMs","decisionFingerprint","retentionClass"];
const POLICY=["policyId","version","fingerprint","retentionClass","minimumRetentionDays","maximumRetentionDays","dispositionAllowlist","active"];
const HOLD=["appealId","tenantId","legalHoldStatus","holdFingerprint","checkedAtMs","expiresAtMs"];
const REQUEST=["requestId","appealId","creatorId","tenantId","disposition","requestedAtMs","retainedUntilMs","policyId","policyVersion","policyFingerprint","decisionFingerprint","reasonCode"];
const SCOPE=["appealId","creatorId","tenantId","purpose"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const DISPOSITIONS=new Set(["delete","pseudonymize"]);
const REASONS=new Set(["retention_expired","verified_subject_request","approved_policy_disposition"]);
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const hash=v=>typeof v==="string"&&HASH.test(v);\nfunction list(v,max){try{if(!Array.isArray(v)||Object.getPrototypeOf(v)!==Array.prototype||v.length<1||v.length>max||Reflect.ownKeys(v).length!==v.length+1)return false;for(let i=0;i<v.length;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d||!Object.hasOwn(d,"value")||!d.enumerable)return false}return true}catch{return false}}
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {appeal:a,policy:p,hold:h,request:q,scope:s,nowMs}=x;
 if(!exact(a,APPEAL)||!exact(p,POLICY)||!exact(h,HOLD)||!exact(q,REQUEST)||!exact(s,SCOPE)||!list(p.dispositionAllowlist,2))return blocked("SHAPE_INVALID");
 const ids=[a.appealId,a.creatorId,a.tenantId,a.retentionClass,p.policyId,p.version,p.retentionClass,h.appealId,h.tenantId,q.requestId,q.appealId,q.creatorId,q.tenantId,q.disposition,q.policyId,q.policyVersion,q.reasonCode,s.appealId,s.creatorId,s.tenantId];
 const hashes=[a.decisionFingerprint,p.fingerprint,h.holdFingerprint,q.policyFingerprint,q.decisionFingerprint];
 const times=[a.closedAtMs,h.checkedAtMs,h.expiresAtMs,q.requestedAtMs,q.retainedUntilMs,nowMs];
 if(!ids.every(id)||!hashes.every(hash)||!times.every(time)||!Number.isInteger(p.minimumRetentionDays)||!Number.isInteger(p.maximumRetentionDays))return blocked("IDENTITY_TIME_OR_FINGERPRINT_INVALID");
 if(a.status!=="closed"||a.closedAtMs>nowMs||!["appeal_standard","appeal_sensitive"].includes(a.retentionClass))return blocked("APPEAL_NOT_CLOSED_OR_RETENTION_CLASS_INVALID");
 if(p.active!==true||p.retentionClass!==a.retentionClass||p.minimumRetentionDays<30||p.maximumRetentionDays<p.minimumRetentionDays||p.maximumRetentionDays>3650||new Set(p.dispositionAllowlist).size!==p.dispositionAllowlist.length||p.dispositionAllowlist.some(v=>!DISPOSITIONS.has(v)))return blocked("RETENTION_POLICY_INVALID");
 const minimumUntil=a.closedAtMs+p.minimumRetentionDays*86400000;
 const maximumUntil=a.closedAtMs+p.maximumRetentionDays*86400000;
 if(!Number.isSafeInteger(minimumUntil)||!Number.isSafeInteger(maximumUntil)||q.retainedUntilMs<minimumUntil||q.retainedUntilMs>maximumUntil||q.retainedUntilMs>nowMs)return blocked("RETENTION_PERIOD_NOT_SATISFIED");
 if(h.appealId!==a.appealId||h.tenantId!==a.tenantId||h.legalHoldStatus!=="none"||h.checkedAtMs>nowMs||h.expiresAtMs<=nowMs||h.expiresAtMs-h.checkedAtMs>60*60*1000)return blocked("LEGAL_HOLD_CHECK_NOT_CLEAR_OR_CURRENT");
 if(q.appealId!==a.appealId||q.creatorId!==a.creatorId||q.tenantId!==a.tenantId||q.policyId!==p.policyId||q.policyVersion!==p.version||q.policyFingerprint!==p.fingerprint||q.decisionFingerprint!==a.decisionFingerprint||q.requestedAtMs>nowMs||q.requestedAtMs<a.closedAtMs||!p.dispositionAllowlist.includes(q.disposition)||!REASONS.has(q.reasonCode))return blocked("DISPOSITION_REQUEST_BINDING_INVALID");
 if(s.appealId!==a.appealId||s.creatorId!==a.creatorId||s.tenantId!==a.tenantId||s.purpose!=="creator_appeal_retention_disposition_preflight")return blocked("SCOPE_MISMATCH");
 return {outcome:"appeal_retention_disposition_preflight_valid",preflightValid:true,requestId:q.requestId,dispositionProposed:q.disposition,legalHoldVerified:false,retentionPolicyVerified:false,dispositionAuthorized:false,deletionAllowed:false,pseudonymizationAllowed:false,dataDeleted:false,dataChanged:false,auditWritten:false,paymentAuthorized:false,executionAllowed:false};
}
export function creatorAppealRetentionDispositionPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
