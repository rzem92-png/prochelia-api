/** BELYBUZ ORBIT audit verification key trust metadata preflight; no key validation. */
const INPUT=["attestation","keySnapshot","revocationSnapshot","scope","nowMs"];
const ATTESTATION=["attestationId","auditId","tenantId","recordFingerprint","keyFingerprint","algorithm","verificationMethod","claimedResult","policyVersion","verifiedAtMs","expiresAtMs"];
const KEY=["keyId","tenantId","keyFingerprint","keyType","algorithm","purpose","status","policyVersion","trustPolicyFingerprint","rotationRecordFingerprint","effectiveAtMs","expiresAtMs","observedAtMs","snapshotExpiresAtMs"];
const REVOCATION=["keyId","tenantId","keyFingerprint","status","revocationStatus","revocationFingerprint","checkedAtMs","expiresAtMs","policyVersion"];
const SCOPE=["attestationId","keyId","tenantId","purpose"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const ALGORITHMS=new Set(["Ed25519","ECDSA-P256-SHA256"]);
const KEYTYPES=new Set(["ed25519_public","ec_p256_public"]);
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const hash=v=>typeof v==="string"&&HASH.test(v);
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {attestation:a,keySnapshot:k,revocationSnapshot:r,scope:s,nowMs}=x;
 if(!exact(a,ATTESTATION)||!exact(k,KEY)||!exact(r,REVOCATION)||!exact(s,SCOPE))return blocked("SHAPE_INVALID");
 const ids=[a.attestationId,a.auditId,a.tenantId,a.algorithm,a.verificationMethod,a.claimedResult,a.policyVersion,k.keyId,k.tenantId,k.keyType,k.algorithm,k.purpose,k.status,k.policyVersion,r.keyId,r.tenantId,r.status,r.revocationStatus,r.policyVersion,s.attestationId,s.keyId,s.tenantId,s.purpose];
 const hashes=[a.recordFingerprint,a.keyFingerprint,k.keyFingerprint,k.trustPolicyFingerprint,k.rotationRecordFingerprint,r.keyFingerprint,r.revocationFingerprint];
 const times=[a.verifiedAtMs,a.expiresAtMs,k.effectiveAtMs,k.expiresAtMs,k.observedAtMs,k.snapshotExpiresAtMs,r.checkedAtMs,r.expiresAtMs,nowMs];
 if(!ids.every(id)||!hashes.every(hash)||!times.every(time))return blocked("IDENTITY_TIME_OR_FINGERPRINT_INVALID");
 if(a.claimedResult!=="verified"||!ALGORITHMS.has(a.algorithm)||a.verifiedAtMs>nowMs||a.expiresAtMs<=nowMs)return blocked("ATTESTATION_NOT_CURRENT_OR_POLICY_INVALID");
 if(k.status!=="active"||!KEYTYPES.has(k.keyType)||k.purpose!=="audit_chain_verification"||k.tenantId!==a.tenantId||k.keyFingerprint!==a.keyFingerprint||k.algorithm!==a.algorithm||k.policyVersion!==a.policyVersion||k.effectiveAtMs>a.verifiedAtMs||k.expiresAtMs<=a.verifiedAtMs||k.expiresAtMs<=nowMs||k.observedAtMs>a.verifiedAtMs||k.observedAtMs>nowMs||k.snapshotExpiresAtMs<=nowMs||k.snapshotExpiresAtMs-k.observedAtMs>2*60*1000||k.snapshotExpiresAtMs>k.expiresAtMs)return blocked("KEY_TRUST_SNAPSHOT_BINDING_INVALID");
 if(r.status!=="snapshot_verified"||r.revocationStatus!=="not_revoked"||r.keyId!==k.keyId||r.tenantId!==k.tenantId||r.keyFingerprint!==k.keyFingerprint||r.policyVersion!==k.policyVersion||r.checkedAtMs>nowMs||r.checkedAtMs>a.verifiedAtMs||r.expiresAtMs<=nowMs||r.expiresAtMs-r.checkedAtMs>2*60*1000)return blocked("REVOCATION_SNAPSHOT_NOT_CURRENT");
 if(s.attestationId!==a.attestationId||s.keyId!==k.keyId||s.tenantId!==a.tenantId||s.purpose!=="appeal_audit_verification_key_trust_preflight")return blocked("SCOPE_MISMATCH");
 return {outcome:"audit_verification_key_trust_preflight_valid",preflightValid:true,keyId:k.keyId,keyFingerprint:k.keyFingerprint,claimedKeyStatus:k.status,claimedRevocationStatus:r.revocationStatus,keyTrustVerified:false,revocationVerified:false,cryptographicSignatureVerified:false,attestationAuthenticityVerified:false,auditWriteAuthorized:false,auditWritten:false,dispositionAuthorized:false,deletionPerformed:false,pseudonymizationPerformed:false,paymentAuthorized:false,executionAllowed:false};
}
export function appealAuditVerificationKeyTrustPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
