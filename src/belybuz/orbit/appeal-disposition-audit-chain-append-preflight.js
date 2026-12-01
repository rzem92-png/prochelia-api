/** BELYBUZ ORBIT audit chain append readiness metadata preflight; no write. */
const INPUT=["audit","ledger","lease","scope","nowMs"];
const AUDIT=["auditId","eventType","proposalId","requestId","recheckId","appealId","creatorId","tenantId","recordFingerprint","idempotencyFingerprint","sequenceNumber","previousRecordFingerprint","status","executionStatus","dispositionStatus","createdAtMs","expiresAtMs"];
const LEDGER=["tenantId","status","lastSequence","lastRecordFingerprint","chainFingerprint","ledgerFingerprint","observedAtMs","expiresAtMs","idempotencyStatus","idempotencyFingerprint","eventIdCollision"];
const LEASE=["leaseId","tenantId","status","auditId","sequenceNumber","previousRecordFingerprint","idempotencyFingerprint","acquiredAtMs","expiresAtMs"];
const SCOPE=["auditId","tenantId","purpose"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const hash=v=>typeof v==="string"&&HASH.test(v);
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {audit:a,ledger:l,lease:e,scope:s,nowMs}=x;
 if(!exact(a,AUDIT)||!exact(l,LEDGER)||!exact(e,LEASE)||!exact(s,SCOPE))return blocked("SHAPE_INVALID");
 const ids=[a.auditId,a.eventType,a.proposalId,a.requestId,a.recheckId,a.appealId,a.creatorId,a.tenantId,a.status,a.executionStatus,a.dispositionStatus,l.tenantId,l.status,l.idempotencyStatus,e.leaseId,e.tenantId,e.status,e.auditId,s.auditId,s.tenantId,s.purpose];
 const hashes=[a.recordFingerprint,a.idempotencyFingerprint,a.previousRecordFingerprint,l.lastRecordFingerprint,l.chainFingerprint,l.ledgerFingerprint,l.idempotencyFingerprint,e.previousRecordFingerprint,e.idempotencyFingerprint];
 const times=[a.createdAtMs,a.expiresAtMs,l.observedAtMs,l.expiresAtMs,e.acquiredAtMs,e.expiresAtMs,nowMs];
 if(!ids.every(id)||!hashes.every(hash)||!times.every(time)||!Number.isSafeInteger(a.sequenceNumber)||a.sequenceNumber<1||!Number.isSafeInteger(l.lastSequence)||l.lastSequence<0||!Number.isSafeInteger(e.sequenceNumber)||e.sequenceNumber<1)return blocked("IDENTITY_TIME_OR_FINGERPRINT_INVALID");
 if(a.status!=="prepared"||a.executionStatus!=="not_executed"||a.dispositionStatus!=="not_authorized"||a.createdAtMs>nowMs||a.expiresAtMs<=nowMs)return blocked("AUDIT_EVENT_NOT_PREPARED_OR_CURRENT");
 if(l.status!=="snapshot_verified"||l.tenantId!==a.tenantId||l.observedAtMs>nowMs||l.expiresAtMs<=nowMs||l.expiresAtMs-l.observedAtMs>2*60*1000||l.idempotencyStatus!=="not_found"||l.eventIdCollision!==false||l.idempotencyFingerprint!==a.idempotencyFingerprint)return blocked("LEDGER_SNAPSHOT_NOT_CURRENT_OR_IDEMPOTENCY_CONFLICT");
 if(a.sequenceNumber!==l.lastSequence+1||a.previousRecordFingerprint!==l.lastRecordFingerprint)return blocked("AUDIT_CHAIN_CONTINUITY_MISMATCH");
 if(e.status!=="reserved"||e.tenantId!==a.tenantId||e.auditId!==a.auditId||e.sequenceNumber!==a.sequenceNumber||e.previousRecordFingerprint!==a.previousRecordFingerprint||e.idempotencyFingerprint!==a.idempotencyFingerprint||e.acquiredAtMs<l.observedAtMs||e.acquiredAtMs>nowMs||e.expiresAtMs<=nowMs||e.expiresAtMs-e.acquiredAtMs>60*1000||e.expiresAtMs>a.expiresAtMs)return blocked("APPEND_LEASE_BINDING_OR_WINDOW_INVALID");
 if(s.auditId!==a.auditId||s.tenantId!==a.tenantId||s.purpose!=="appeal_disposition_audit_chain_append_preflight")return blocked("SCOPE_MISMATCH");
 return {outcome:"audit_chain_append_preflight_valid",preflightValid:true,auditId:a.auditId,sequenceNumber:a.sequenceNumber,chainContinuityMetadataMatched:true,ledgerSnapshotVerified:false,chainCryptographicallyVerified:false,idempotencyLedgerVerified:false,leaseVerified:false,appendAuthorized:false,auditWritten:false,dispositionAuthorized:false,deletionPerformed:false,pseudonymizationPerformed:false,paymentAuthorized:false,executionAllowed:false};
}
export function appealDispositionAuditChainAppendPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
