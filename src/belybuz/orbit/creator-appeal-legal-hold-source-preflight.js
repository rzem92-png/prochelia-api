/** BELYBUZ ORBIT legal-hold source metadata preflight; no registry access or authorization. */
const INPUT=["appeal","holdSnapshot","source","verification","scope","nowMs"];
const APPEAL=["appealId","creatorId","tenantId","status","closedAtMs","decisionFingerprint","retentionClass"];
const HOLD=["appealId","tenantId","legalHoldStatus","holdFingerprint","checkedAtMs","expiresAtMs","sourceRecordId","sourceVersion","sourceFingerprint"];
const SOURCE=["sourceId","sourceType","sourceSystem","authorityClass","accessBasis","recordId","recordVersion","recordFingerprint","appealId","creatorId","tenantId","legalHoldStatus","sourceOwnerId","createdAtMs","updatedAtMs","expiresAtMs"];
const VERIFICATION=["verificationId","verifierId","actorId","role","tenantId","verifiedAtMs","expiresAtMs","method","verificationFingerprint","sourceRecordId","sourceFingerprint","conflictFree"];
const SCOPE=["appealId","creatorId","tenantId","requestActorId","purpose"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const ROLES=new Set(["legal_compliance","privacy_officer"]);
const METHODS=new Set(["registry_readback","signed_metadata_check","dual_control_attestation"]);
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const hash=v=>typeof v==="string"&&HASH.test(v);
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {appeal:a,holdSnapshot:h,source:s,verification:v,scope:c,nowMs}=x;
 if(!exact(a,APPEAL)||!exact(h,HOLD)||!exact(s,SOURCE)||!exact(v,VERIFICATION)||!exact(c,SCOPE))return blocked("SHAPE_INVALID");
 const ids=[a.appealId,a.creatorId,a.tenantId,a.retentionClass,h.appealId,h.tenantId,h.sourceRecordId,h.sourceVersion,s.sourceId,s.sourceType,s.sourceSystem,s.authorityClass,s.accessBasis,s.recordId,s.recordVersion,s.appealId,s.creatorId,s.tenantId,s.legalHoldStatus,s.sourceOwnerId,v.verificationId,v.verifierId,v.actorId,v.role,v.tenantId,v.method,v.sourceRecordId,c.appealId,c.creatorId,c.tenantId,c.requestActorId];
 const hashes=[a.decisionFingerprint,h.holdFingerprint,h.sourceFingerprint,s.recordFingerprint,v.verificationFingerprint,v.sourceFingerprint];
 const times=[a.closedAtMs,h.checkedAtMs,h.expiresAtMs,s.createdAtMs,s.updatedAtMs,s.expiresAtMs,v.verifiedAtMs,v.expiresAtMs,nowMs];
 if(!ids.every(id)||!hashes.every(hash)||!times.every(time))return blocked("IDENTITY_TIME_OR_FINGERPRINT_INVALID");
 if(a.status!=="closed"||a.closedAtMs>nowMs||!["appeal_standard","appeal_sensitive"].includes(a.retentionClass))return blocked("APPEAL_SCOPE_INVALID");
 if(!["none","active"].includes(h.legalHoldStatus)||h.appealId!==a.appealId||h.tenantId!==a.tenantId||h.checkedAtMs>nowMs||h.expiresAtMs<=nowMs||h.expiresAtMs-h.checkedAtMs>60*60*1000)return blocked("HOLD_SNAPSHOT_INVALID");
 if(s.sourceType!=="legal_hold_registry"||s.sourceSystem!=="authoritative_registry"||s.authorityClass!=="authoritative"||s.accessBasis!=="compliance_case_lookup")return blocked("SOURCE_AUTHORITY_METADATA_INVALID");
 if(s.appealId!==a.appealId||s.creatorId!==a.creatorId||s.tenantId!==a.tenantId||s.legalHoldStatus!==h.legalHoldStatus||s.recordId!==h.sourceRecordId||s.recordVersion!==h.sourceVersion||s.recordFingerprint!==h.sourceFingerprint||s.updatedAtMs<s.createdAtMs||s.updatedAtMs>nowMs||s.createdAtMs>a.closedAtMs||s.expiresAtMs<=nowMs||s.expiresAtMs-s.updatedAtMs>24*60*60*1000||nowMs-s.updatedAtMs>24*60*60*1000||h.checkedAtMs<s.updatedAtMs||h.expiresAtMs>s.expiresAtMs)return blocked("SOURCE_RECORD_BINDING_OR_FRESHNESS_INVALID");
 if(v.tenantId!==a.tenantId||v.sourceRecordId!==s.recordId||v.sourceFingerprint!==s.recordFingerprint||v.verifiedAtMs<s.updatedAtMs||v.verifiedAtMs<h.checkedAtMs||v.verifiedAtMs>nowMs||v.expiresAtMs<=nowMs||v.expiresAtMs>v.verifiedAtMs+30*60*1000||v.expiresAtMs>h.expiresAtMs||v.expiresAtMs>s.expiresAtMs||v.conflictFree!==true||!ROLES.has(v.role)||!METHODS.has(v.method)||v.verifierId!==v.actorId)return blocked("VERIFICATION_METADATA_INVALID");
 if(v.verifierId===s.sourceOwnerId||v.actorId===s.sourceOwnerId||v.verifierId===c.requestActorId||v.actorId===c.requestActorId||v.verifierId===a.creatorId||v.actorId===a.creatorId||s.sourceOwnerId===a.creatorId||s.sourceOwnerId===c.requestActorId)return blocked("REVIEWER_NOT_INDEPENDENT");
 if(c.appealId!==a.appealId||c.creatorId!==a.creatorId||c.tenantId!==a.tenantId||c.purpose!=="creator_appeal_legal_hold_source_preflight")return blocked("SCOPE_MISMATCH");
 return {outcome:"appeal_legal_hold_source_preflight_valid",preflightValid:true,sourceSnapshotMetadataValidated:true,provenanceVerified:false,authoritativeSourceVerified:false,legalHoldVerified:false,dispositionAuthorized:false,deletionAllowed:false,pseudonymizationAllowed:false,dataChanged:false,auditWritten:false,paymentAuthorized:false,executionAllowed:false};
}
export function creatorAppealLegalHoldSourcePreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
