/** BELYBUZ ORBIT single-use permit consumption receipt metadata preflight; no consumption/write. */
const INPUT=["permit","receipt","audit","consumer","scope","nowMs"];
const PERMIT=["permitId","tenantId","creatorId","appealId","proposalId","requestId","operation","status","maxUses","useCount","version","permitFingerprint","authorizationFingerprint","decisionFingerprint","policyFingerprint","holdFingerprint","quorumFingerprint","idempotencyFingerprint","issuedAtMs","expiresAtMs","consumedAtMs","consumedBy","consumptionFingerprint"];
const RECEIPT=["receiptId","permitId","tenantId","permitFingerprint","consumptionFingerprint","idempotencyFingerprint","useCount","version","status","auditId","auditRecordFingerprint","auditSequenceNumber","chainFingerprint","consumedAtMs","recordedAtMs","expiresAtMs"];
const AUDIT=["auditId","tenantId","status","eventType","permitId","permitFingerprint","consumptionFingerprint","idempotencyFingerprint","recordFingerprint","sequenceNumber","chainFingerprint","createdAtMs","expiresAtMs","executionStatus","operationExecutionStatus"];
const CONSUMER=["consumerId","tenantId","role","status","authorizationFingerprint","authorizationExpiresAtMs"];
const SCOPE=["receiptId","permitId","tenantId","purpose"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const OPS=new Set(["delete","pseudonymize"]);
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const hash=v=>typeof v==="string"&&HASH.test(v);
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {permit:p,receipt:r,audit:a,consumer:c,scope:s,nowMs}=x;
 if(!exact(p,PERMIT)||!exact(r,RECEIPT)||!exact(a,AUDIT)||!exact(c,CONSUMER)||!exact(s,SCOPE))return blocked("SHAPE_INVALID");
 const ids=[p.permitId,p.tenantId,p.creatorId,p.appealId,p.proposalId,p.requestId,p.operation,p.status,p.consumedBy,r.receiptId,r.permitId,r.tenantId,r.status,r.auditId,a.auditId,a.tenantId,a.status,a.eventType,a.permitId,a.executionStatus,a.operationExecutionStatus,c.consumerId,c.tenantId,c.role,c.status,s.receiptId,s.permitId,s.tenantId,s.purpose];
 const hashes=[p.permitFingerprint,p.authorizationFingerprint,p.decisionFingerprint,p.policyFingerprint,p.holdFingerprint,p.quorumFingerprint,p.idempotencyFingerprint,p.consumptionFingerprint,r.permitFingerprint,r.consumptionFingerprint,r.idempotencyFingerprint,r.auditRecordFingerprint,r.chainFingerprint,a.permitFingerprint,a.consumptionFingerprint,a.idempotencyFingerprint,a.recordFingerprint,a.chainFingerprint,c.authorizationFingerprint];
 const times=[p.issuedAtMs,p.expiresAtMs,p.consumedAtMs,r.consumedAtMs,r.recordedAtMs,r.expiresAtMs,a.createdAtMs,a.expiresAtMs,c.authorizationExpiresAtMs,nowMs];
 if(!ids.every(id)||!hashes.every(hash)||!times.every(time)||![p.maxUses,p.useCount,p.version,r.useCount,r.version,r.auditSequenceNumber,a.sequenceNumber].every(v=>Number.isSafeInteger(v)&&v>=0)&&r.auditSequenceNumber>=1&&a.sequenceNumber>=1)return blocked("IDENTITY_TIME_OR_FINGERPRINT_INVALID");
 if(!OPS.has(p.operation)||p.status!=="consumed"||p.maxUses!==1||p.useCount!==1||p.version<2||p.issuedAtMs>p.consumedAtMs||p.consumedAtMs>=p.expiresAtMs||p.consumedAtMs>nowMs)return blocked("PERMIT_CONSUMPTION_CLAIM_INVALID");
 if(r.status!=="prepared"||r.permitId!==p.permitId||r.tenantId!==p.tenantId||r.permitFingerprint!==p.permitFingerprint||r.consumptionFingerprint!==p.consumptionFingerprint||r.idempotencyFingerprint!==p.idempotencyFingerprint||r.useCount!==1||r.version!==p.version||r.consumedAtMs!==p.consumedAtMs||r.auditSequenceNumber<1||r.recordedAtMs<p.consumedAtMs||r.recordedAtMs>nowMs||r.expiresAtMs<=nowMs||r.expiresAtMs-r.recordedAtMs>5*60*1000)return blocked("RECEIPT_BINDING_OR_WINDOW_INVALID");
 if(c.status!=="active"||c.role!=="permit_consumer"||c.tenantId!==p.tenantId||c.consumerId!==p.consumedBy||c.authorizationExpiresAtMs<=nowMs)return blocked("CONSUMER_AUTHORIZATION_INVALID");
 if(a.status!=="prepared"||a.eventType!=="single_use_permit_consumption_receipt_preflight"||a.permitId!==p.permitId||a.tenantId!==p.tenantId||a.permitFingerprint!==p.permitFingerprint||a.consumptionFingerprint!==p.consumptionFingerprint||a.idempotencyFingerprint!==p.idempotencyFingerprint||a.recordFingerprint!==r.auditRecordFingerprint||a.sequenceNumber!==r.auditSequenceNumber||a.chainFingerprint!==r.chainFingerprint||a.createdAtMs<r.recordedAtMs||a.createdAtMs>nowMs||a.expiresAtMs<=nowMs||a.expiresAtMs>r.expiresAtMs||a.executionStatus!=="not_executed"||a.operationExecutionStatus!=="not_started")return blocked("AUDIT_RECEIPT_BINDING_OR_WINDOW_INVALID");
 if(s.receiptId!==r.receiptId||s.permitId!==p.permitId||s.tenantId!==p.tenantId||s.purpose!=="appeal_disposition_permit_consumption_receipt_preflight")return blocked("SCOPE_MISMATCH");
 return {outcome:"permit_consumption_receipt_preflight_valid",preflightValid:true,receiptId:r.receiptId,permitId:p.permitId,claimedUseCount:r.useCount,consumptionVerified:false,permitAuthorityVerified:false,idempotencyVerified:false,auditChainVerified:false,receiptPersisted:false,operationAuthorized:false,operationStarted:false,deletionPerformed:false,pseudonymizationPerformed:false,paymentAuthorized:false,executionAllowed:false};
}
export function appealDispositionPermitConsumptionReceiptPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
