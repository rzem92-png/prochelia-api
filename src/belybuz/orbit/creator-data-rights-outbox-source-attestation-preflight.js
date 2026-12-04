/** Outbox source attestation metadata gate; cryptographic verification is intentionally not performed. */
const INPUT=["scope","attestation","nowMs"],SCOPE=["tenantId","eventId","consumer","purpose"];
const AT=["schemaVersion","issuer","keyId","algorithm","tenantId","eventId","consumer","resourceType","resourceId","action","issuedAtMs","expiresAtMs","signature"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;const SIG=/^[A-Za-z0-9_-]{86}$/;
function canonicalEd25519Signature(value){
 if(typeof value!=="string"||!SIG.test(value))return false;
 try{
  const decoded=atob(value.replace(/-/g,"+").replace(/_/g,"/")+"==");
  if(decoded.length!==64)return false;
  return btoa(decoded).split("+").join("-").split("/").join("_").replace(/=+$/g,"")===value;
 }catch{return false}
}
const blocked=code=>({outcome:"blocked",code,attestationReturned:false,signatureVerified:false,sourceAuthorized:false,mutationPerformed:false,dispatchAttempted:false,executionAllowed:false});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const proto=Object.getPrototypeOf(v);if(proto!==Object.prototype&&proto!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v),tm=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(x){if(!exact(x,INPUT))return blocked("INPUT_SHAPE");const {scope:s,attestation:a,nowMs}=x;if(!exact(s,SCOPE)||!exact(a,AT))return blocked("SHAPE_INVALID");
 if(![s.tenantId,s.eventId,s.consumer,s.purpose,a.issuer,a.keyId,a.tenantId,a.eventId,a.consumer,a.resourceType,a.resourceId,a.action].every(id)||a.schemaVersion!==1||a.algorithm!=="Ed25519"||!tm(a.issuedAtMs)||!tm(a.expiresAtMs)||!tm(nowMs)||!canonicalEd25519Signature(a.signature))return blocked("VALUE_INVALID");
 if(s.purpose!=="creator_data_rights_outbox_source_attestation_preflight")return blocked("PURPOSE_INVALID");
 if(["tenantId","eventId","consumer"].some(k=>s[k]!==a[k]))return blocked("SCOPE_BINDING_INVALID");
 if(a.issuedAtMs>nowMs+30000)return blocked("ISSUED_IN_FUTURE");
 if(a.expiresAtMs<=nowMs)return blocked("ATTESTATION_EXPIRED");
 if(a.expiresAtMs<=a.issuedAtMs||a.expiresAtMs-a.issuedAtMs>300000)return blocked("TTL_INVALID");
 return {outcome:"attestation_candidate",schemaVersion:1,scopeBound:true,algorithmAllowlisted:true,keyIdPresent:true,issuerPresent:true,signatureShapeValid:true,attestationContentReturned:false,signatureVerified:false,keyTrustVerified:false,issuerAuthorized:false,sourceAuthorized:false,mutationPerformed:false,dispatchAttempted:false,executionAllowed:false};
}
export function creatorDataRightsOutboxSourceAttestationPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
