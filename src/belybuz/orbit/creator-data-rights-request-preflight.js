/** CB-007 privacy-rights request envelope preflight. Metadata-only; no rights fulfillment. */
const INPUT=["request","identity","policy","inventory","scope","nowMs"];
const REQUEST=["requestId","subjectId","tenantId","subjectType","rightType","status","receivedAtMs","deadlineAtMs","requestFingerprint","identityProofFingerprint","policyId","policyVersion","policyFingerprint","jurisdiction","purpose"];
const IDENTITY=["subjectId","tenantId","actorId","verifierId","verifierRole","verificationStatus","method","proofFingerprint","verifiedAtMs","expiresAtMs","representativeAuthorized","representativeFingerprint","conflictFree"];
const POLICY=["policyId","version","fingerprint","jurisdiction","active","allowedRights","maxResponseDays","dataClassAllowlist","reviewRequired","expiresAtMs"];
const RECORD=["recordFingerprint","dataClass","subjectId","tenantId","classification","exportable","thirdPartyPresent","specialCategory","legalHoldStatus","retentionRequired","action","updatedAtMs"];
const SCOPE=["requestId","subjectId","tenantId","actorId","purpose"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const RIGHTS=new Set(["access","portability","rectification","erasure","restriction","objection"]);
const METHODS=new Set(["reauthenticated_session","manual_document_check","representative_authority_check"]);
const ROLES=new Set(["privacy_officer","authorized_support"]);
const CLASSES=new Set(["ordinary","account","profile","content","transaction","derived","third_party","sensitive","security"]);
const EXPORTABLE_CLASSES=new Set(["ordinary","account","profile","content","transaction"]);
const ACTIONS={access:new Set(["include","exclude","review"]),portability:new Set(["include","exclude","review"]),erasure:new Set(["eligible","defer","exclude","review"]),rectification:new Set(["review","exclude"]),restriction:new Set(["review","exclude"]),objection:new Set(["review","exclude"])};
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
function safeArray(a,min,max){try{if(!Array.isArray(a)||Object.getPrototypeOf(a)!==Array.prototype||a.length<min||a.length>max)return false;const keys=Reflect.ownKeys(a);if(keys.length!==a.length+1||!keys.includes("length"))return false;for(let i=0;i<a.length;i++){const d=Object.getOwnPropertyDescriptor(a,String(i));if(!d||!Object.hasOwn(d,"value")||!d.enumerable)return false}return true}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);
const hash=v=>typeof v==="string"&&HASH.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const jurisdiction=v=>typeof v==="string"&&/^(EU|[A-Z]{2})$/.test(v);
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {request:r,identity:i,policy:p,inventory:a,scope:s,nowMs}=x;
 if(!exact(r,REQUEST)||!exact(i,IDENTITY)||!exact(p,POLICY)||!exact(s,SCOPE)||!safeArray(a,0,50)||!safeArray(p.allowedRights,1,6)||!safeArray(p.dataClassAllowlist,1,30))return blocked("SHAPE_INVALID");
 const ids=[r.requestId,r.subjectId,r.tenantId,r.subjectType,r.rightType,r.status,r.policyId,r.policyVersion,r.purpose,i.subjectId,i.tenantId,i.actorId,i.verifierId,i.verifierRole,i.verificationStatus,i.method,p.policyId,p.version,p.jurisdiction,s.requestId,s.subjectId,s.tenantId,s.actorId,s.purpose];
 if(!ids.every(id)||!jurisdiction(r.jurisdiction)||!jurisdiction(p.jurisdiction)||!hashesValid([r.requestFingerprint,r.identityProofFingerprint,r.policyFingerprint,i.proofFingerprint,p.fingerprint])||!timesValid([r.receivedAtMs,r.deadlineAtMs,i.verifiedAtMs,i.expiresAtMs,p.expiresAtMs,nowMs]))return blocked("IDENTITY_TIME_OR_FINGERPRINT_INVALID");
 if(r.subjectType!=="individual"||!RIGHTS.has(r.rightType)||!["received","submitted"].includes(r.status)||r.receivedAtMs>nowMs||r.deadlineAtMs<=nowMs||r.deadlineAtMs<=r.receivedAtMs||r.purpose!=="creator_data_rights_request_preflight")return blocked("REQUEST_INVALID_OR_EXPIRED");
 if(i.subjectId!==r.subjectId||i.tenantId!==r.tenantId||i.actorId!==s.actorId||i.verifierId===i.actorId||i.verifierId===r.subjectId||!ROLES.has(i.verifierRole)||i.verificationStatus!=="verified"||!METHODS.has(i.method)||i.proofFingerprint!==r.identityProofFingerprint||i.verifiedAtMs>nowMs||i.expiresAtMs<=nowMs||i.expiresAtMs-i.verifiedAtMs>30*60*1000||i.conflictFree!==true)return blocked("IDENTITY_VERIFICATION_METADATA_INVALID");
 if(i.representativeAuthorized===true){if(i.actorId===r.subjectId||!hash(i.representativeFingerprint))return blocked("REPRESENTATIVE_AUTHORITY_METADATA_INVALID")}else if(i.representativeAuthorized!==false||i.representativeFingerprint!==null||i.actorId!==r.subjectId)return blocked("REPRESENTATIVE_AUTHORITY_METADATA_INVALID");
 if(p.policyId!==r.policyId||p.version!==r.policyVersion||p.fingerprint!==r.policyFingerprint||p.jurisdiction!==r.jurisdiction||p.active!==true||p.reviewRequired!==true||p.expiresAtMs<=nowMs||!Number.isInteger(p.maxResponseDays)||p.maxResponseDays<1||p.maxResponseDays>90||!safeArray(p.allowedRights,1,6)||!safeArray(p.dataClassAllowlist,1,30)||!p.allowedRights.every(v=>RIGHTS.has(v))||new Set(p.allowedRights).size!==p.allowedRights.length||!p.dataClassAllowlist.every(id)||new Set(p.dataClassAllowlist).size!==p.dataClassAllowlist.length||!p.allowedRights.includes(r.rightType)||!Number.isSafeInteger(r.receivedAtMs+p.maxResponseDays*24*60*60*1000)||r.deadlineAtMs>r.receivedAtMs+p.maxResponseDays*24*60*60*1000)return blocked("POLICY_METADATA_INVALID");
 if(s.requestId!==r.requestId||s.subjectId!==r.subjectId||s.tenantId!==r.tenantId||s.purpose!==r.purpose)return blocked("SCOPE_MISMATCH");
 const seen=new Set();let eligible=0,review=0,excluded=0;
 for(const rec of a){
  if(!exact(rec,RECORD))return blocked("INVENTORY_SCHEMA_INVALID");
  if(!hash(rec.recordFingerprint)||!id(rec.dataClass)||!id(rec.subjectId)||!id(rec.tenantId)||!CLASSES.has(rec.classification)||!["none","active","unknown"].includes(rec.legalHoldStatus)||!time(rec.updatedAtMs)||typeof rec.exportable!=="boolean"||typeof rec.thirdPartyPresent!=="boolean"||typeof rec.specialCategory!=="boolean"||typeof rec.retentionRequired!=="boolean"||!ACTIONS[r.rightType].has(rec.action))return blocked("INVENTORY_METADATA_INVALID");
  if(seen.has(rec.recordFingerprint))return blocked("DUPLICATE_INVENTORY_FINGERPRINT");seen.add(rec.recordFingerprint);
  if(rec.subjectId!==r.subjectId||rec.tenantId!==r.tenantId||rec.updatedAtMs>nowMs)return blocked("INVENTORY_SCOPE_OR_CHRONOLOGY_INVALID");
  const allowlisted=p.dataClassAllowlist.includes(rec.dataClass);
  if((rec.action==="include"||rec.action==="eligible")&&!allowlisted)return blocked("DATA_CLASS_NOT_ALLOWLISTED");
  if(rec.action==="include"&&(!rec.exportable||rec.thirdPartyPresent||rec.specialCategory||rec.legalHoldStatus!=="none"||!EXPORTABLE_CLASSES.has(rec.classification)))return blocked("EXPORT_RECORD_INELIGIBLE");
  if(rec.action==="eligible"&&(rec.retentionRequired||rec.legalHoldStatus!=="none"||rec.thirdPartyPresent||rec.specialCategory||!EXPORTABLE_CLASSES.has(rec.classification)))return blocked("ERASURE_RECORD_INELIGIBLE");
  if(rec.action==="include"||rec.action==="eligible")eligible++;
  else if(rec.action==="review"||rec.action==="defer")review++;
  else excluded++;
 }
 return {outcome:"creator_data_rights_request_preflight_valid",preflightValid:true,identityMetadataValidated:true,policyMetadataValidated:true,inventoryMetadataValidated:true,inventoryCount:a.length,eligibleRecordCount:eligible,reviewRecordCount:review,excludedRecordCount:excluded,reviewRequired:true,identityVerified:false,policyVerified:false,rightsFulfilled:false,dataExported:false,dataChanged:false,auditWritten:false,executionAllowed:false};
}
function hashesValid(v){return v.every(hash)}
function timesValid(v){return v.every(time)}
export function creatorDataRightsRequestPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
