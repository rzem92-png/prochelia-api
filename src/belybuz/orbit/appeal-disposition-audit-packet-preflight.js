/** BELYBUZ ORBIT disposition audit-packet preview preflight; no write. */
const INPUT=["proposal","recheck","request","approvals","scope","audit","nowMs"];
const PROPOSAL=["proposalId","appealId","creatorId","tenantId","decisionFingerprint","retentionPolicyFingerprint","holdSnapshotFingerprint","requestFingerprint","mode","reasonCode","status","proposedAtMs","expiresAtMs","requesterId","holdVerifierId","dataOwnerId","policyVersion"];
const RECHECK=["recheckId","proposalId","appealId","creatorId","tenantId","requestFingerprint","mode","status","holdStatus","holdSnapshotFingerprint","checkedAtMs","expiresAtMs"];
const REQUEST=["requestId","proposalId","appealId","creatorId","tenantId","requestFingerprint","mode","reasonCode","status","requesterId","requestedAtMs","expiresAtMs"];
const APPROVAL=["approvalId","approverId","tenantId","role","status","decision","requestFingerprint","authorizationFingerprint","approvedAtMs","expiresAtMs"];
const SCOPE=["proposalId","creatorId","tenantId","purpose"];
const AUDIT=["eventId","proposalId","appealId","creatorId","tenantId","eventType","mode","reasonCode","requestFingerprint","proposalFingerprint","decisionFingerprint","retentionPolicyFingerprint","holdSnapshotFingerprint","approvalSetFingerprint","actorId","actorRole","eventSequence","previousEventFingerprint","eventFingerprint","occurredAtMs","createdAtMs","policyVersion"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const MODES=new Set(["delete","pseudonymize"]);
const REASONS=new Set(["retention_expired","user_request","legal_policy","other_allowlisted"]);
const EVENT_TYPES=new Set(["retention_disposition_proposed","retention_disposition_approval_quorum_recorded"]);
const ACTOR_ROLES=new Set(["privacy_auditor","compliance_auditor"]);
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
function safeArray(v,n){try{if(!Array.isArray(v)||Object.getPrototypeOf(v)!==Array.prototype||v.length!==n||Reflect.ownKeys(v).length!==n+1)return false;for(let i=0;i<n;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d||!Object.hasOwn(d,"value")||!d.enumerable)return false}return true}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const hash=v=>typeof v==="string"&&HASH.test(v);
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {proposal:p,recheck:c,request:q,approvals:a,scope:s,audit:e,nowMs}=x;
 if(!exact(p,PROPOSAL)||!exact(c,RECHECK)||!exact(q,REQUEST)||!safeArray(a,2)||!a.every(v=>exact(v,APPROVAL))||!exact(s,SCOPE)||!exact(e,AUDIT))return blocked("SHAPE_INVALID");
 const ids=[p.proposalId,p.appealId,p.creatorId,p.tenantId,p.requestFingerprint,p.requesterId,p.holdVerifierId,p.dataOwnerId,p.policyVersion,c.recheckId,c.proposalId,c.appealId,c.creatorId,c.tenantId,q.requestId,q.proposalId,q.appealId,q.creatorId,q.tenantId,q.requesterId,s.proposalId,s.creatorId,s.tenantId,e.eventId,e.proposalId,e.appealId,e.creatorId,e.tenantId,e.eventType,e.mode,e.reasonCode,e.actorId,e.actorRole,e.policyVersion];
 const hashes=[p.decisionFingerprint,p.retentionPolicyFingerprint,p.holdSnapshotFingerprint,p.requestFingerprint,c.requestFingerprint,c.holdSnapshotFingerprint,q.requestFingerprint,e.requestFingerprint,e.proposalFingerprint,e.decisionFingerprint,e.retentionPolicyFingerprint,e.holdSnapshotFingerprint,e.approvalSetFingerprint,e.previousEventFingerprint,e.eventFingerprint,...a.flatMap(v=>[v.requestFingerprint,v.authorizationFingerprint])];
 const times=[p.proposedAtMs,p.expiresAtMs,c.checkedAtMs,c.expiresAtMs,q.requestedAtMs,q.expiresAtMs,e.occurredAtMs,e.createdAtMs,nowMs,...a.flatMap(v=>[v.approvedAtMs,v.expiresAtMs])];
 if(!ids.every(id)||!hashes.every(hash)||!times.every(time)||!Number.isSafeInteger(e.eventSequence)||e.eventSequence<1)return blocked("IDENTITY_TIME_OR_FINGERPRINT_INVALID");
 if(p.status!=="pending_approval"||p.proposedAtMs>nowMs||p.expiresAtMs<=nowMs||!MODES.has(p.mode)||!REASONS.has(p.reasonCode))return blocked("PROPOSAL_NOT_CURRENT_OR_POLICY_INVALID");
 if(c.status!=="clear_recheck_valid"||c.holdStatus!=="clear"||c.proposalId!==p.proposalId||c.appealId!==p.appealId||c.creatorId!==p.creatorId||c.tenantId!==p.tenantId||c.requestFingerprint!==p.requestFingerprint||c.mode!==p.mode||c.holdSnapshotFingerprint!==p.holdSnapshotFingerprint||c.checkedAtMs<p.proposedAtMs||c.checkedAtMs>nowMs||c.expiresAtMs<=nowMs||c.expiresAtMs-c.checkedAtMs>5*60*1000)return blocked("RECHECK_OR_HOLD_BINDING_INVALID");
 if(q.status!=="pending_approval"||q.proposalId!==p.proposalId||q.appealId!==p.appealId||q.creatorId!==p.creatorId||q.tenantId!==p.tenantId||q.requestFingerprint!==p.requestFingerprint||q.mode!==p.mode||q.reasonCode!==p.reasonCode||q.requesterId!==p.requesterId||q.requestedAtMs<p.proposedAtMs||q.requestedAtMs>nowMs||q.expiresAtMs<=nowMs||q.expiresAtMs>p.expiresAtMs)return blocked("REQUEST_BINDING_OR_WINDOW_INVALID");
 if(a.some(v=>v.tenantId!==p.tenantId||v.status!=="active"||v.decision!=="approve"||v.requestFingerprint!==p.requestFingerprint||v.approvedAtMs<c.checkedAtMs||v.approvedAtMs>nowMs||v.expiresAtMs<=nowMs||v.expiresAtMs>p.expiresAtMs)||new Set(a.map(v=>v.approverId)).size!==2||a[0].role===a[1].role||a.some(v=>!["retention_authorizer","privacy_officer"].includes(v.role)||[p.requesterId,p.holdVerifierId,p.dataOwnerId,p.creatorId].includes(v.approverId)))return blocked("APPROVAL_QUORUM_BINDING_INVALID");
 if(s.proposalId!==p.proposalId||s.creatorId!==p.creatorId||s.tenantId!==p.tenantId||s.purpose!=="appeal_disposition_audit_packet_preflight")return blocked("SCOPE_MISMATCH");
 const approvedAt=Math.max(...a.map(v=>v.approvedAtMs));
 if(e.proposalId!==p.proposalId||e.appealId!==p.appealId||e.creatorId!==p.creatorId||e.tenantId!==p.tenantId||e.mode!==p.mode||e.reasonCode!==p.reasonCode||e.requestFingerprint!==p.requestFingerprint||e.decisionFingerprint!==p.decisionFingerprint||e.retentionPolicyFingerprint!==p.retentionPolicyFingerprint||e.holdSnapshotFingerprint!==p.holdSnapshotFingerprint||e.occurredAtMs<approvedAt||e.occurredAtMs>nowMs||e.createdAtMs>nowMs||e.createdAtMs>e.occurredAtMs||e.createdAtMs<e.occurredAtMs-5*60*1000||e.eventType!=="retention_disposition_approval_quorum_recorded"||!EVENT_TYPES.has(e.eventType)||!ACTOR_ROLES.has(e.actorRole)||[p.requesterId,p.holdVerifierId,p.dataOwnerId,p.creatorId,...a.map(v=>v.approverId)].includes(e.actorId))return blocked("AUDIT_PACKET_BINDING_OR_ACTOR_INVALID");
 return {outcome:"disposition_audit_packet_preflight_valid",preflightValid:true,eventId:e.eventId,eventSequence:e.eventSequence,eventType:e.eventType,auditPayloadMinimized:true,auditFingerprintVerified:false,appendOnlyVerified:false,actorAuthorized:false,auditWriteAuthorized:false,auditWritten:false,dispositionAuthorized:false,deletionPerformed:false,pseudonymizationPerformed:false,paymentAuthorized:false,executionAllowed:false};
}
export function appealDispositionAuditPacketPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
