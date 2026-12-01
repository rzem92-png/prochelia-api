/**
 * BELYBUZ trust evidence eligibility preflight.
 * Evidence eligibility only: no reputation score, ranking or public badge.
 */
const INPUT=["evidence","scope","actor","nowMs"];
const EVIDENCE=["evidenceId","creatorId","tenantId","type","outcome","verified","independentVerifierId","disputeState","fingerprint","completedAtMs","recordedAtMs"];
const SCOPE=["creatorId","tenantId","purpose"];
const ACTOR=["role","actorId","userId","tenantId"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;const HASH=/^[a-f0-9]{64}$/;
const TYPES=new Set(["completed_delivery","accepted_resolution"]);
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const n=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(input){
 if(!exact(input,INPUT))return blocked("INPUT_SHAPE");
 const {evidence:e,scope:s,actor:a,nowMs}=input;
 if(!Array.isArray(e)||e.length>50||!exact(s,SCOPE)||!exact(a,ACTOR))return blocked("SHAPE_INVALID");
 if(![s.creatorId,s.tenantId,a.actorId,a.userId,a.tenantId].every(v=>typeof v==="string"&&ID.test(v)))return blocked("IDENTITY_INVALID");
 if(s.purpose!=="trust_evidence_review"||a.tenantId!==s.tenantId)return blocked("SCOPE_MISMATCH");
 if(a.role!=="creator"||a.actorId!==a.userId||a.userId!==s.creatorId)return blocked("ACTOR_INVALID");
 if(!n(nowMs))return blocked("TIME_INVALID");
 const seen=new Set(), eligible=[];
 for(const item of e){
  if(!exact(item,EVIDENCE))return blocked("EVIDENCE_SHAPE");
  if(![item.evidenceId,item.creatorId,item.tenantId].every(v=>typeof v==="string"&&ID.test(v))||!HASH.test(item.fingerprint)||!n(item.completedAtMs)||!n(item.recordedAtMs))return blocked("EVIDENCE_INVALID");
  if(seen.has(item.evidenceId))return blocked("DUPLICATE_EVIDENCE");seen.add(item.evidenceId);
  if(item.creatorId!==s.creatorId||item.tenantId!==s.tenantId)return blocked("EVIDENCE_SCOPE_MISMATCH");
  if(!TYPES.has(item.type)||item.outcome!=="accepted"||item.verified!==true||item.disputeState!=="none"||typeof item.independentVerifierId!=="string"||!ID.test(item.independentVerifierId)||item.independentVerifierId===item.creatorId)return blocked("EVIDENCE_NOT_QUALIFIED");
  if(item.completedAtMs>item.recordedAtMs||item.recordedAtMs>nowMs)return blocked("EVIDENCE_TIME_INVALID");
  eligible.push({evidenceId:item.evidenceId,type:item.type,fingerprint:item.fingerprint,completedAtMs:item.completedAtMs,verifiedByIndependentReviewer:true});
 }
 return {outcome:"evidence_eligibility_checked",creatorId:s.creatorId,tenantId:s.tenantId,eligibleEvidence:eligible,eligibleCount:eligible.length,excludedEvidenceCount:0,trustScoreComputed:false,rankingAllowed:false,publicBadgeIssued:false,profileDisclosure:false,executionAllowed:false};
}
export function trustEvidenceEligibility(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
