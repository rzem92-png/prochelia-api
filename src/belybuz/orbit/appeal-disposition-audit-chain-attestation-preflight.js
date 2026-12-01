/** BELYBUZ ORBIT audit-chain verification attestation metadata preflight; no cryptographic verification. */
const INPUT=["audit","ledger","attestation","verifier","scope","nowMs"];
const AUDIT=["auditId","tenantId","creatorId","recorderId","approverIds","recordFingerprint","idempotencyFingerprint","sequenceNumber","previousRecordFingerprint","status","executionStatus","dispositionStatus","createdAtMs","expiresAtMs"];
const LEDGER=["tenantId","status","lastSequence","lastRecordFingerprint","chainFingerprint","ledgerFingerprint","observedAtMs","expiresAtMs"];
const ATTESTATION=["attestationId","auditId","tenantId","recordFingerprint","previousRecordFingerprint","sequenceNumber","ledgerFingerprint","chainFingerprint","signedPayloadFingerprint","signatureFingerprint","keyFingerprint","algorithm","verificationMethod","claimedResult","verifierId","verifierAuthorizationFingerprint","verifiedAtMs","expiresAtMs","policyVersion"];
const VERIFIER=["verifierId","tenantId","role","status","authorizationFingerprint","authorizationExpiresAtMs"];
const SCOPE=["attestationId","auditId","tenantId","purpose"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const ALGORITHMS=new Set(["Ed25519","ECDSA-P256-SHA256"]);
const METHODS=new Set(["signature_and_chain_digest","signature_only"]);
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
function safeArray(v,n){try{if(!Array.isArray(v)||Object.getPrototypeOf(v)!==Array.prototype||v.length!==n||Reflect.ownKeys(v).length!==n+1)return false;for(let i=0;i<n;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d||!Object.hasOwn(d,"value")||!d.enumerable)return false}return true}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const hash=v=>typeof v==="string"&&HASH.test(v);
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {audit:a,ledger:l,attestation:t,verifier:v,scope:s,nowMs}=x;
 if(!exact(a,AUDIT)||!safeArray(a.approverIds,2)||!exact(l,LEDGER)||!exact(t,ATTESTATION)||!exact(v,VERIFIER)||!exact(s,SCOPE))return blocked("SHAPE_INVALID");
 const ids=[a.auditId,a.tenantId,a.creatorId,a.recorderId,a.status,a.executionStatus,a.dispositionStatus,...a.approverIds,l.tenantId,l.status,t.attestationId,t.auditId,t.tenantId,t.algorithm,t.verificationMethod,t.claimedResult,t.verifierId,t.policyVersion,v.verifierId,v.tenantId,v.role,v.status,s.attestationId,s.auditId,s.tenantId,s.purpose];
 const hashes=[a.recordFingerprint,a.idempotencyFingerprint,a.previousRecordFingerprint,l.lastRecordFingerprint,l.chainFingerprint,l.ledgerFingerprint,t.recordFingerprint,t.previousRecordFingerprint,t.ledgerFingerprint,t.chainFingerprint,t.signedPayloadFingerprint,t.signatureFingerprint,t.keyFingerprint,t.verifierAuthorizationFingerprint,v.authorizationFingerprint];
 const times=[a.createdAtMs,a.expiresAtMs,l.observedAtMs,l.expiresAtMs,t.verifiedAtMs,t.expiresAtMs,v.authorizationExpiresAtMs,nowMs];
 if(!ids.every(id)||!hashes.every(hash)||!times.every(time)||!Number.isSafeInteger(a.sequenceNumber)||a.sequenceNumber<1||!Number.isSafeInteger(t.sequenceNumber)||t.sequenceNumber<1||!Number.isSafeInteger(l.lastSequence)||l.lastSequence<0)return blocked("IDENTITY_TIME_OR_FINGERPRINT_INVALID");
 if(a.status!=="prepared"||a.executionStatus!=="not_executed"||a.dispositionStatus!=="not_authorized"||a.createdAtMs>nowMs||a.expiresAtMs<=nowMs)return blocked("AUDIT_EVENT_NOT_PREPARED_OR_CURRENT");
 if(l.status!=="snapshot_verified"||l.tenantId!==a.tenantId||l.observedAtMs>nowMs||l.expiresAtMs<=nowMs||l.expiresAtMs-l.observedAtMs>2*60*1000)return blocked("LEDGER_SNAPSHOT_NOT_CURRENT");
 if(v.status!=="active"||v.role!=="audit_integrity_verifier"||v.tenantId!==a.tenantId||v.authorizationExpiresAtMs<=nowMs||[a.creatorId,a.recorderId,...a.approverIds].includes(v.verifierId)||new Set(a.approverIds).size!==2)return blocked("VERIFIER_AUTHORIZATION_INVALID");
 if(t.claimedResult!=="verified"||!ALGORITHMS.has(t.algorithm)||!METHODS.has(t.verificationMethod)||t.auditId!==a.auditId||t.tenantId!==a.tenantId||t.recordFingerprint!==a.recordFingerprint||t.previousRecordFingerprint!==a.previousRecordFingerprint||t.sequenceNumber!==a.sequenceNumber||t.ledgerFingerprint!==l.ledgerFingerprint||t.chainFingerprint!==l.chainFingerprint||t.verifierId!==v.verifierId||t.verifierAuthorizationFingerprint!==v.authorizationFingerprint||t.verifiedAtMs<l.observedAtMs||t.verifiedAtMs>nowMs||t.expiresAtMs<=nowMs||t.expiresAtMs-t.verifiedAtMs>2*60*1000||t.expiresAtMs>a.expiresAtMs)return blocked("ATTESTATION_BINDING_OR_WINDOW_INVALID");
 if(s.attestationId!==t.attestationId||s.auditId!==a.auditId||s.tenantId!==a.tenantId||s.purpose!=="appeal_disposition_audit_chain_attestation_preflight")return blocked("SCOPE_MISMATCH");
 return {outcome:"audit_chain_attestation_preflight_valid",preflightValid:true,attestationId:t.attestationId,claimedResult:t.claimedResult,signatureVerified:false,chainCryptographicallyVerified:false,verifierAuthorityVerified:false,attestationAuthenticityVerified:false,auditWriteAuthorized:false,auditWritten:false,dispositionAuthorized:false,deletionPerformed:false,pseudonymizationPerformed:false,paymentAuthorized:false,executionAllowed:false};
}
export function appealDispositionAuditChainAttestationPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
