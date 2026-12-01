/**
 * ORBIT opportunity source-provenance preflight.
 * Validates claimed provenance metadata only; it does not fetch, ingest, match or publish opportunities.
 */
const INPUT=["records","scope","actor","nowMs"];
const RECORD=["recordId","opportunityId","tenantId","sourceKind","accessBasis","sourceOwnerId","sourceStatus","rightsStatus","verificationStatus","verifierId","sourceFingerprint","contentFingerprint","attributionFingerprint","publishedAtMs","observedAtMs","expiresAtMs"];
const SCOPE=["tenantId","purpose"];
const ACTOR=["role","actorId","tenantId"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const MAX_RECORDS=25, MAX_AGE_MS=7*24*60*60*1000, MAX_FUTURE_SKEW_MS=5*60*1000, MAX_SOURCE_LIFETIME_MS=90*24*60*60*1000;
const BASIS={official_public:"public_source",partner_catalogue:"partner_contract",creator_submitted:"creator_permission",platform_catalogue:"platform_owned"};
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){
 try{
  if(!v||typeof v!=="object"||Array.isArray(v))return false;
  const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;
  const own=Reflect.ownKeys(v);
  if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;
  return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable});
 }catch{return false}
}
function safeArray(v,max){
 try{
  if(!Array.isArray(v)||Object.getPrototypeOf(v)!==Array.prototype||v.length<1||v.length>max)return false;
  const keys=Reflect.ownKeys(v);
  if(keys.length!==v.length+1||!keys.includes("length"))return false;
  for(let i=0;i<v.length;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d||!Object.hasOwn(d,"value")||!d.enumerable)return false}
  return true;
 }catch{return false}
}
const id=v=>typeof v==="string"&&ID.test(v), n=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(input){
 if(!exact(input,INPUT))return blocked("INPUT_SHAPE");
 const {records,scope,actor,nowMs}=input;
 if(!safeArray(records,MAX_RECORDS)||!exact(scope,SCOPE)||!exact(actor,ACTOR))return blocked("SHAPE_INVALID");
 if(!id(scope.tenantId)||scope.purpose!=="opportunity_source_preflight"||!id(actor.actorId)||!id(actor.tenantId)||actor.role!=="source_reviewer"||actor.tenantId!==scope.tenantId)return blocked("SCOPE_OR_ACTOR_INVALID");
 if(!n(nowMs))return blocked("TIME_INVALID");
 const seenRecord=new Set(),seenSource=new Set(),seenContent=new Set(),eligible=[];
 for(const r of records){
  if(!exact(r,RECORD))return blocked("RECORD_SHAPE_INVALID");
  if(![r.recordId,r.opportunityId,r.tenantId,r.sourceOwnerId,r.verifierId].every(id)||![r.sourceFingerprint,r.contentFingerprint,r.attributionFingerprint].every(v=>typeof v==="string"&&HASH.test(v))||![r.publishedAtMs,r.observedAtMs,r.expiresAtMs].every(n))return blocked("RECORD_INVALID");
  if(r.tenantId!==scope.tenantId)return blocked("TENANT_SCOPE_MISMATCH");
  if(seenRecord.has(r.recordId)||seenSource.has(r.sourceFingerprint)||seenContent.has(r.contentFingerprint))return blocked("DUPLICATE_SOURCE");
  seenRecord.add(r.recordId);seenSource.add(r.sourceFingerprint);seenContent.add(r.contentFingerprint);
  if(!Object.hasOwn(BASIS,r.sourceKind)||r.accessBasis!==BASIS[r.sourceKind])return blocked("SOURCE_BASIS_MISMATCH");
  if(r.sourceStatus!=="active"||r.rightsStatus!=="verified"||r.verificationStatus!=="verified"||r.verifierId===r.sourceOwnerId)return blocked("SOURCE_NOT_QUALIFIED");\n  if(actor.actorId===r.sourceOwnerId||actor.actorId===r.verifierId)return blocked("SOURCE_REVIEWER_NOT_INDEPENDENT");
  if(r.observedAtMs>nowMs+MAX_FUTURE_SKEW_MS||r.publishedAtMs>nowMs+MAX_FUTURE_SKEW_MS||r.publishedAtMs>r.observedAtMs+MAX_FUTURE_SKEW_MS||nowMs-r.observedAtMs>MAX_AGE_MS||r.expiresAtMs<=nowMs||r.expiresAtMs<=r.publishedAtMs||r.expiresAtMs>r.publishedAtMs+MAX_SOURCE_LIFETIME_MS)return blocked("SOURCE_TIME_INVALID");
  eligible.push({recordId:r.recordId,opportunityId:r.opportunityId,sourceKind:r.sourceKind,sourceFingerprint:r.sourceFingerprint,contentFingerprint:r.contentFingerprint,attributionFingerprint:r.attributionFingerprint,expiresAtMs:r.expiresAtMs});
 }
 return {outcome:"source_provenance_preflight_valid",tenantId:scope.tenantId,eligibleRecords:eligible,eligibleCount:eligible.length,sourceProofRequired:true,externalFetchPerformed:false,opportunityCreated:false,matchingAllowed:false,rankingAllowed:false,creatorProfileDisclosure:false,sourceDisclosure:false,executionAllowed:false};
}
export function opportunitySourceProvenance(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
