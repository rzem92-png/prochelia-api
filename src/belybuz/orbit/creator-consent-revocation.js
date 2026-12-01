/**
 * BELYBUZ creator consent revocation preflight.
 * Pure validation; does not persist, revoke, disclose, notify or execute.
 */
const INPUT=["consent","revocation","scope","actor","nowMs"];
const CONSENT=["consentId","creatorId","tenantId","purpose","version","fingerprint","grantedAtMs","expiresAtMs","status"];
const REV=["consentId","creatorId","tenantId","purpose","consentFingerprint","revocationId","revocationFingerprint","revokedAtMs","reason"];
const SCOPE=["creatorId","tenantId","purpose"];
const ACTOR=["role","actorId","userId","tenantId"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;const HASH=/^[a-f0-9]{64}$/;
const REASONS=new Set(["creator_request","consent_withdrawal","policy_change","account_closure","security_incident"]);
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v), n=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {consent:c,revocation:r,scope:s,actor:a,nowMs}=x;
 if(!exact(c,CONSENT)||!exact(r,REV)||!exact(s,SCOPE)||!exact(a,ACTOR))return blocked("SHAPE_INVALID");
 if(![c.consentId,c.creatorId,c.tenantId,c.purpose,c.version,r.consentId,r.creatorId,r.tenantId,r.purpose,r.revocationId].every(id)||![c.fingerprint,r.consentFingerprint,r.revocationFingerprint].every(v=>typeof v==="string"&&HASH.test(v))||![c.grantedAtMs,c.expiresAtMs,r.revokedAtMs,nowMs].every(n))return blocked("IDENTITY_OR_TIME_INVALID");
 if(c.status!=="active"||c.expiresAtMs<=nowMs||c.grantedAtMs>nowMs||c.expiresAtMs<=c.grantedAtMs)return blocked("CONSENT_NOT_ACTIVE");
 if(c.consentId!==r.consentId||c.creatorId!==r.creatorId||c.tenantId!==r.tenantId||c.purpose!==r.purpose||c.fingerprint!==r.consentFingerprint)return blocked("REVOCATION_BINDING_MISMATCH");
 if(s.creatorId!==c.creatorId||s.tenantId!==c.tenantId||s.purpose!==c.purpose||a.tenantId!==c.tenantId||a.role!=="creator"||a.actorId!==a.userId||a.userId!==c.creatorId)return blocked("SCOPE_OR_ACTOR_MISMATCH");
 if(!REASONS.has(r.reason)||r.revokedAtMs>nowMs||r.revokedAtMs<c.grantedAtMs)return blocked("REVOCATION_INVALID");
 return {outcome:"consent_revocation_preflight_valid",creatorId:c.creatorId,tenantId:c.tenantId,purpose:c.purpose,consentId:c.consentId,consentFingerprint:c.fingerprint,revocationFingerprint:r.revocationFingerprint,revoked:true,revocationEffective:true,disclosureAllowed:false,matchingAllowed:false,rankingAllowed:false,executionAllowed:false,persistencePerformed:false,consentStateMutationPerformed:false};
}
export function creatorConsentRevocationPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
