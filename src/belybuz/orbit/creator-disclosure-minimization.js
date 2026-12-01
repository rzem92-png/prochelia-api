/**
 * ORBIT creator disclosure minimization preflight.
 * Whitelist and consent validation only; never fetches or discloses profile data.
 */
const INPUT=["request","scope","actor","nowMs"];
const REQUEST=["creatorId","tenantId","fields","consent","consentVersion","consentFingerprint","consentedAtMs","expiresAtMs"];
const SCOPE=["creatorId","tenantId","purpose"];
const ACTOR=["role","actorId","userId","tenantId"];
const FIELD=["field","value","valueFingerprint"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;const HASH=/^[a-f0-9]{64}$/;
const ALLOWED=new Set(["displayName","skills","serviceCategory","publicPortfolioSummary"]);
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
function arr(v,max){try{if(!Array.isArray(v)||Object.getPrototypeOf(v)!==Array.prototype||v.length<1||v.length>max||Reflect.ownKeys(v).length!==v.length+1)return false;for(let i=0;i<v.length;i++){const d=Object.getOwnPropertyDescriptor(v,String(i));if(!d||!Object.hasOwn(d,"value")||!d.enumerable)return false}return true}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v), n=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(input){
 if(!exact(input,INPUT))return blocked("INPUT_SHAPE");
 const {request:r,scope:s,actor:a,nowMs}=input;
 if(!exact(r,REQUEST)||!exact(s,SCOPE)||!exact(a,ACTOR)||!arr(r.fields,4))return blocked("SHAPE_INVALID");
 if(![r.creatorId,r.tenantId,s.creatorId,s.tenantId,a.actorId,a.userId,a.tenantId].every(id))return blocked("IDENTITY_INVALID");
 if(r.creatorId!==s.creatorId||r.tenantId!==s.tenantId||a.tenantId!==s.tenantId||s.purpose!=="creator_public_disclosure_preflight")return blocked("SCOPE_MISMATCH");
 if(a.role!=="creator"||a.actorId!==a.userId||a.userId!==s.creatorId)return blocked("ACTOR_INVALID");
 if(r.consent!==true)return blocked("CONSENT_NOT_GRANTED");
 if(!n(nowMs)||!id(r.consentVersion)||!HASH.test(r.consentFingerprint)||!n(r.consentedAtMs)||!n(r.expiresAtMs))return blocked("CONSENT_INVALID");
 if(r.consentedAtMs>nowMs||r.expiresAtMs<=nowMs||r.expiresAtMs<=r.consentedAtMs||r.expiresAtMs-r.consentedAtMs>90*24*60*60*1000)return blocked("CONSENT_TIME_INVALID");
 const seen=new Set(),approved=[];
 for(const f of r.fields){
  if(!exact(f,FIELD)||!id(f.field)||typeof f.value!=="string"||f.value.length>500||!HASH.test(f.valueFingerprint))return blocked("FIELD_INVALID");
  if(seen.has(f.field))return blocked("DUPLICATE_FIELD");seen.add(f.field);
  if(!ALLOWED.has(f.field))return blocked("FIELD_NOT_PUBLIC_ALLOWLISTED");
  if(f.value.trim().length===0)return blocked("FIELD_EMPTY");
  approved.push({field:f.field,valueFingerprint:f.valueFingerprint});
 }
 return {outcome:"disclosure_preflight_valid",preflightValid:true,disclosureReady:false,creatorId:s.creatorId,tenantId:s.tenantId,approvedFields:approved,approvedFieldCount:approved.length,rawValuesReturned:false,contactDataDisclosure:false,protectedDataDisclosure:false,profileDisclosed:false,consentVerified:false,consentProofVerified:false,consentProofRequired:true,publicationAllowed:false,matchingAllowed:false,rankingAllowed:false,executionAllowed:false};
}
export function creatorDisclosureMinimization(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
