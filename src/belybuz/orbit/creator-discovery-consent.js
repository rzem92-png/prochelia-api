/**
 * ORBIT creator discovery consent guard.
 * Consent is a narrow, revocable, time-bounded permission—not authorization to expose a profile.
 * No ranking, profile disclosure, matching, AI, storage or execution.
 */
const INPUT=["consent","scope","actor","nowMs"];
const CONSENT=["consentId","creatorId","tenantId","purpose","discoverable","policyVersion","consentFingerprint","grantedAtMs","expiresAtMs","revokedAtMs"];
const SCOPE=["creatorId","tenantId","purpose"];
const ACTOR=["role","actorId","userId","tenantId"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const blocked=code=>({outcome:"blocked",code});
const safeTime=n=>Number.isSafeInteger(n)&&n>=0;
function evaluate(input){
 if(!exact(input,INPUT))return blocked("INPUT_SHAPE");
 const {consent:c,scope:s,actor:a,nowMs}=input;
 if(!exact(c,CONSENT)||!exact(s,SCOPE)||!exact(a,ACTOR))return blocked("SHAPE_INVALID");
 if(![c.consentId,c.creatorId,c.tenantId,c.policyVersion,s.creatorId,s.tenantId,a.actorId,a.userId,a.tenantId].every(v=>typeof v==="string"&&ID.test(v))||!HASH.test(c.consentFingerprint))return blocked("IDENTITY_INVALID");
 if(![c.grantedAtMs,c.expiresAtMs,nowMs].every(safeTime)||(c.revokedAtMs!==null&&!safeTime(c.revokedAtMs)))return blocked("TIME_INVALID");
 if(c.purpose!=="opportunity_discovery"||s.purpose!=="opportunity_discovery")return blocked("PURPOSE_MISMATCH");
 if(c.creatorId!==s.creatorId||c.tenantId!==s.tenantId||a.tenantId!==c.tenantId)return blocked("SCOPE_MISMATCH");
 if(a.role!=="creator"||a.actorId!==c.creatorId||a.userId!==c.creatorId)return blocked("ACTOR_INVALID");
 if(c.discoverable!==true)return blocked("CONSENT_NOT_GRANTED");
 if(c.revokedAtMs!==null)return blocked("CONSENT_REVOKED");
 if(c.grantedAtMs>nowMs||c.expiresAtMs<=nowMs||c.expiresAtMs<=c.grantedAtMs)return blocked("CONSENT_EXPIRED_OR_INVALID");
 return {outcome:"consent_valid",consentId:c.consentId,creatorId:c.creatorId,tenantId:c.tenantId,purpose:c.purpose,policyVersion:c.policyVersion,consentFingerprint:c.consentFingerprint,validUntilMs:c.expiresAtMs,profileDisclosure:false,matchingAllowed:false,rankingAllowed:false,executionAllowed:false};
}
export function creatorDiscoveryConsent(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
