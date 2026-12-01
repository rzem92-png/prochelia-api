/** BELYBUZ ORBIT disposition approval quorum metadata preflight; no execution. */
const INPUT=["proposal","recheck","request","approvals","scope","nowMs"];
const PROPOSAL=["proposalId","appealId","creatorId","tenantId","decisionFingerprint","retentionPolicyFingerprint","holdSnapshotFingerprint","requestFingerprint","mode","reasonCode","status","proposedAtMs","expiresAtMs","requesterId","holdVerifierId","dataOwnerId","policyVersion"];
const RECHECK=["recheckId","proposalId","appealId","creatorId","tenantId","requestFingerprint","mode","status","holdStatus","holdSnapshotFingerprint","checkedAtMs","expiresAtMs"];
const REQUEST=["requestId","proposalId","appealId","creatorId","tenantId","requestFingerprint","mode","reasonCode","status","requesterId","requestedAtMs","expiresAtMs"];
const APPROVAL=["approvalId","approverId","tenantId","role","status","decision","requestFingerprint","authorizationFingerprint","approvedAtMs","expiresAtMs"];
const SCOPE=["proposalId","creatorId","tenantId","purpose"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const MODES=new Set(["delete","pseudonymize"]);
const REASONS=new Set(["retention_expired","user_request","legal_policy","other_allowlisted"]);
const ROLES=new Set(["retention_authorizer","privacy_officer"]);
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
function safeArray(v,n){try{if(!Array.isArray(v)||Object.getPrototypeOf(v)!==Array.prototype||v.length!==n||Reflect.ownKeys(v).length!==n+1)return false;for(let i=0;i<n;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d||!Object.hasOwn(d,"value")||!d.enumerable)return false}return true}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const hash=v=>typeof v==="string"&&HASH.test(v);
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {proposal:p,recheck:c,request:q,approvals:a,scope:s,nowMs}=x;
 if(!exact(p,PROPOSAL)||!exact(c,RECHECK)||!exact(q,REQUEST)||!safeArray(a,2)||!exact(s,SCOPE)||!a.every(v=>exact(v,APPROVAL)))return blocked("SHAPE_INVALID");
 const ids=[p.proposalId,p.appealId,p.creatorId,p.tenantId,p.requestFingerprint,p.requesterId,p.holdVerifierId,p.dataOwnerId,p.policyVersion,c.recheckId,c.proposalId,c.appealId,c.creatorId,c.tenantId,q.requestId,q.proposalId,q.appealId,q.creatorId,q.tenantId,q.requesterId,s.proposalId,s.creatorId,s.tenantId,...a.flatMap(v=>[v.approvalId,v.approverId,v.tenantId,v.role,v.decision,v.status])];
 const hashes=[p.decisionFingerprint,p.retentionPolicyFingerprint,p.holdSnapshotFingerprint,p.requestFingerprint,c.requestFingerprint,c.holdSnapshotFingerprint,q.requestFingerprint,...a.flatMap(v=>[v.requestFingerprint,v.authorizationFingerprint])];
 const times=[p.proposedAtMs,p.expiresAtMs,c.checkedAtMs,c.expiresAtMs,q.requestedAtMs,q.expiresAtMs,nowMs,...a.flatMap(v=>[v.approvedAtMs,v.expiresAtMs])];
 if(!ids.every(id)||!hashes.every(hash)||!times.every(time))return blocked("IDENTITY_TIME_OR_FINGERPRINT_INVALID");
 if(p.status!=="pending_approval"||p.proposedAtMs>nowMs||p.expiresAtMs<=nowMs||p.expiresAtMs-p.proposedAtMs>24*60*60*1000||!MODES.has(p.mode)||!REASONS.has(p.reasonCode))return blocked("PROPOSAL_NOT_CURRENT_OR_POLICY_INVALID");
 if(c.status!=="clear_recheck_valid"||c.holdStatus!=="clear"||c.proposalId!==p.proposalId||c.appealId!==p.appealId||c.creatorId!==p.creatorId||c.tenantId!==p.tenantId||c.requestFingerprint!==p.requestFingerprint||c.mode!==p.mode||c.holdSnapshotFingerprint!==p.holdSnapshotFingerprint||c.checkedAtMs<p.proposedAtMs||c.checkedAtMs>nowMs||c.expiresAtMs<=nowMs||c.expiresAtMs-c.checkedAtMs>5*60*1000)return blocked("RECHECK_OR_HOLD_BINDING_INVALID");
 if(q.status!=="pending_approval"||q.proposalId!==p.proposalId||q.appealId!==p.appealId||q.creatorId!==p.creatorId||q.tenantId!==p.tenantId||q.requestFingerprint!==p.requestFingerprint||q.mode!==p.mode||q.reasonCode!==p.reasonCode||q.requesterId!==p.requesterId||q.requestedAtMs<p.proposedAtMs||q.requestedAtMs>nowMs||q.expiresAtMs<=nowMs||q.expiresAtMs>p.expiresAtMs)return blocked("REQUEST_BINDING_OR_WINDOW_INVALID");
 if(s.proposalId!==p.proposalId||s.creatorId!==p.creatorId||s.tenantId!==p.tenantId||s.purpose!=="appeal_disposition_approval_quorum_preflight")return blocked("SCOPE_MISMATCH");
 const approvers=a.map(v=>v.approverId);
 if(new Set(approvers).size!==2||approvers.some(v=>[p.requesterId,p.holdVerifierId,p.dataOwnerId,p.creatorId].includes(v)))return blocked("APPROVER_SEPARATION_INVALID");
 for(const v of a){if(v.tenantId!==p.tenantId||!ROLES.has(v.role)||v.status!=="active"||v.decision!=="approve"||v.requestFingerprint!==p.requestFingerprint||v.approvedAtMs<c.checkedAtMs||v.approvedAtMs>nowMs||v.expiresAtMs<=nowMs||v.expiresAtMs>p.expiresAtMs)return blocked("APPROVAL_BINDING_OR_AUTH_SNAPSHOT_INVALID")}
 if(a[0].role===a[1].role||Math.abs(a[0].approvedAtMs-a[1].approvedAtMs)>24*60*60*1000)return blocked("APPROVAL_ROLE_DIVERSITY_OR_CHRONOLOGY_INVALID");
 return {outcome:"disposition_approval_quorum_preflight_valid",preflightValid:true,proposalId:p.proposalId,approvalCount:2,approverSeparationChecked:true,approvalAuthorityVerified:false,legalHoldVerified:false,policyVerified:false,atomicRecheckPerformed:false,dispositionAuthorized:false,deletionPerformed:false,pseudonymizationPerformed:false,auditWritten:false,paymentAuthorized:false,executionAllowed:false};
}
export function appealDispositionApprovalQuorumPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
