/** Composition-only binding of root-chain and canonical revocation evidence candidates. */
const INPUT=["scope","rootChainCandidate","keyRef","revocationSnapshot","revocationDigestCandidate","nowMs"];
const SCOPE=["tenantId","eventId","consumer","purpose"];
const CHAIN=["rootChainBound","signatureVerified","keySnapshotFingerprintConsistent","rootSignatureVerified","keySnapshotFingerprint","rootTrustVerified","keyTrustVerified","revocationVerified","sourceAuthorized"];
const KEY=["issuer","keyId","tenantId","eventId","consumer","keyFingerprint","snapshotFingerprint"];
const REV=["issuer","keyId","tenantId","eventId","consumer","keyFingerprint","status","checkedAtMs","expiresAtMs","policyVersion","revocationFingerprint"];
const DIGEST=["outcome","revocationFingerprintConsistent","revocationVerified","authorityVerified","statusCandidate","revocationFingerprint","scopeBound","mutationPerformed","retryPermitted","dispatchAttempted","executionAllowed"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const tm=v=>Number.isSafeInteger(v)&&v>=0;
const blocked=code=>({outcome:"blocked",code,revocationEvidenceBundleBound:false,rootTrustVerified:false,keyTrustVerified:false,revocationVerified:false,authorityVerified:false,sourceAuthorized:false,mutationPerformed:false,retryPermitted:false,dispatchAttempted:false,executionAllowed:false});
function exact(v,keys){
 try{
  if(!v||typeof v!=="object"||Array.isArray(v))return false;
  const p=Object.getPrototypeOf(v);
  if(p!==Object.prototype&&p!==null)return false;
  const own=Reflect.ownKeys(v);
  if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;
  return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable});
 }catch{return false}
}
const id=v=>typeof v==="string"&&ID.test(v);
const hash=v=>typeof v==="string"&&HASH.test(v);
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {scope:s,rootChainCandidate:c,keyRef:k,revocationSnapshot:r,revocationDigestCandidate:d,nowMs}=x;
 if(!exact(s,SCOPE)||!exact(c,CHAIN)||!exact(k,KEY)||!exact(r,REV)||!exact(d,DIGEST))return blocked("SHAPE_INVALID");
 if(![s.tenantId,s.eventId,s.consumer,s.purpose,k.issuer,k.keyId,k.tenantId,k.eventId,k.consumer,r.issuer,r.keyId,r.tenantId,r.eventId,r.consumer,r.policyVersion].every(id)||
    ![k.keyFingerprint,k.snapshotFingerprint,c.keySnapshotFingerprint,r.keyFingerprint,r.revocationFingerprint,d.revocationFingerprint].every(hash)||
    !tm(nowMs)||![r.checkedAtMs,r.expiresAtMs].every(tm)||
    ![c.rootChainBound,c.signatureVerified,c.keySnapshotFingerprintConsistent,c.rootSignatureVerified,c.rootTrustVerified,c.keyTrustVerified,c.revocationVerified,c.sourceAuthorized,d.revocationFingerprintConsistent,d.revocationVerified,d.authorityVerified].every(v=>typeof v==="boolean")||
    typeof d.statusCandidate!=="string")return blocked("VALUE_INVALID");
 if(s.purpose!=="creator_data_rights_outbox_root_chain_revocation_digest_bundle_preflight")return blocked("PURPOSE_INVALID");
 if(c.rootChainBound!==true||c.signatureVerified!==true||c.keySnapshotFingerprintConsistent!==true||c.rootSignatureVerified!==true||
    c.rootTrustVerified!==false||c.keyTrustVerified!==false||c.revocationVerified!==false||c.sourceAuthorized!==false)return blocked("ROOT_CHAIN_CANDIDATE_INVALID");
 if(d.outcome!=="revocation_snapshot_fingerprint_candidate"||d.revocationFingerprintConsistent!==true||d.revocationVerified!==false||d.authorityVerified!==false||d.scopeBound!==true||d.mutationPerformed!==false||d.retryPermitted!==false||d.dispatchAttempted!==false||d.executionAllowed!==false||
    d.statusCandidate!==r.status||d.revocationFingerprint!==r.revocationFingerprint)return blocked("REVOCATION_DIGEST_CANDIDATE_INVALID");
 if([ "tenantId","eventId","consumer" ].some(v=>s[v]!==k[v]||s[v]!==r[v])||
    k.issuer!==r.issuer||k.keyId!==r.keyId||k.keyFingerprint!==r.keyFingerprint||
    c.keySnapshotFingerprint!==k.snapshotFingerprint)return blocked("CROSS_BINDING_INVALID");
 if(r.status==="revoked")return blocked("KEY_REVOKED");
 if(r.status!=="not_revoked")return blocked("REVOCATION_STATUS_BLOCKED");
 if(r.checkedAtMs>nowMs||r.expiresAtMs<=nowMs||r.expiresAtMs<=r.checkedAtMs||r.expiresAtMs-r.checkedAtMs>120000)return blocked("FRESHNESS_INVALID");
 return {outcome:"root_chain_revocation_digest_bundle_candidate",revocationEvidenceBundleBound:true,rootTrustVerified:false,keyTrustVerified:false,revocationVerified:false,authorityVerified:false,sourceAuthorized:false,mutationPerformed:false,retryPermitted:false,dispatchAttempted:false,executionAllowed:false};
}
export function creatorDataRightsOutboxRootChainRevocationDigestBundlePreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
