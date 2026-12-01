/**
 * Pure dispute-review preflight. It validates a proposed independent review record;
 * it does not adjudicate, change deal state, release funds or authorize payment.
 */
const INPUT=["deal","scope","actor","review","expectedVersion","nowMs"];
const DEAL=["dealId","tenantId","creatorId","requesterId","status","version","disputeReasonCode","evidenceFingerprints","disputedAtMs","termsFingerprint"];
const SCOPE=["tenantId","dealId"];
const ACTOR=["role","actorId","userId","tenantId"];
const REVIEW=["reviewId","reviewerId","decision","reasonCode","evidenceFingerprints","rationaleFingerprint","reviewedAtMs","policyVersion"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/, HASH=/^[a-f0-9]{64}$/;
const DECISIONS=new Set(["creator_favor","requester_favor","partial","mediation_required","insufficient_evidence"]);
const REASONS=new Set(["scope","quality","payment_terms","communication","safety","evidence_integrity"]);
function plain(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);return own.length===keys.length&&own.every(k=>typeof k==="string"&&keys.includes(k))&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v), n=v=>Number.isSafeInteger(v)&&v>=0;
const hashes=v=>Array.isArray(v)&&v.length>=1&&v.length<=20&&v.every(x=>typeof x==="string"&&HASH.test(x))&&new Set(v).size===v.length;
const blocked=code=>({outcome:"blocked",code});
function unsafe(input){
 if(!plain(input,INPUT))return blocked("INPUT_SHAPE");
 const {deal:d,scope:s,actor:a,review:r,expectedVersion,nowMs}=input;
 if(!plain(d,DEAL)||!plain(s,SCOPE)||!plain(a,ACTOR)||!plain(r,REVIEW))return blocked("SHAPE_INVALID");
 if(![d.dealId,d.tenantId,d.creatorId,d.requesterId,s.tenantId,s.dealId,a.actorId,a.userId,a.tenantId,r.reviewId,r.reviewerId,r.policyVersion].every(id)||!HASH.test(d.termsFingerprint)||!HASH.test(r.rationaleFingerprint))return blocked("IDENTITY_INVALID");
 if(!hashes(d.evidenceFingerprints)||!hashes(r.evidenceFingerprints)||!n(d.version)||!n(expectedVersion)||!n(d.disputedAtMs)||!n(r.reviewedAtMs)||!n(nowMs))return blocked("RECORD_INVALID");
 if(!DECISIONS.has(r.decision)||!REASONS.has(r.reasonCode)||!REASONS.has(d.disputeReasonCode))return blocked("DECISION_INVALID");
 if(d.status!=="disputed")return blocked("DEAL_NOT_DISPUTED");
 if(s.tenantId!==d.tenantId||s.dealId!==d.dealId||a.tenantId!==s.tenantId)return blocked("SCOPE_MISMATCH");
 if(a.role!=="dispute_reviewer"||a.actorId!==r.reviewerId||a.userId!==r.reviewerId||r.reviewerId===d.creatorId||r.reviewerId===d.requesterId)return blocked("REVIEWER_NOT_INDEPENDENT");
 if(d.version!==expectedVersion)return blocked("VERSION_CONFLICT");
 if(r.reviewedAtMs!==nowMs||r.reviewedAtMs<d.disputedAtMs)return blocked("REVIEW_TIME_INVALID");
 if(!r.evidenceFingerprints.every(h=>d.evidenceFingerprints.includes(h)))return blocked("EVIDENCE_NOT_IN_CASE");
 if(d.version===Number.MAX_SAFE_INTEGER)return blocked("VERSION_EXHAUSTED");
 return {outcome:"review_preflight_valid",review:{reviewId:r.reviewId,dealId:d.dealId,tenantId:d.tenantId,reviewerId:r.reviewerId,decision:r.decision,reasonCode:r.reasonCode,evidenceFingerprints:[...r.evidenceFingerprints],rationaleFingerprint:r.rationaleFingerprint,reviewedAtMs:r.reviewedAtMs,policyVersion:r.policyVersion,expectedDealVersion:d.version},dealStatusChangeAllowed:false,paymentAuthorized:false,fundsReleaseAllowed:false};
}
export function disputeReviewPreflight(input){try{return unsafe(input)}catch{return blocked("UNSAFE_INPUT")}}
