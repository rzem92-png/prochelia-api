/**
 * Deterministic creator-opportunity eligibility. No ranking, engagement score, data exposure or side effects.
 * Inputs must be server-validated public offer and verified creator capability snapshots.
 */
const INPUT=["offer","creator","scope","nowMs"];
const OFFER=["offerId","tenantId","status","visibility","currency","netMinor","durationMinutes","requiredSkills","category","deadlineMs","termsFingerprint"];
const CREATOR=["creatorId","tenantId","discoverable","verifiedSkills","currencies","categoryIds","minimumNetMinor","maximumDurationMinutes","availableUntilMs"];
const SCOPE=["tenantId"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/, HASH=/^[a-f0-9]{64}$/, CUR=/^[A-Z]{3}$/, SKILL=/^[a-z0-9_-]{1,64}$/;
function plain(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);return own.length===keys.length&&own.every(k=>typeof k==="string"&&keys.includes(k))&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v), n=v=>Number.isSafeInteger(v)&&v>=0;
const uniqueList=(v,regex,max=100)=>Array.isArray(v)&&v.length<=max&&v.every(x=>typeof x==="string"&&regex.test(x))&&new Set(v).size===v.length;
const blocked=code=>({outcome:"blocked",code});
function unsafe(input){
 if(!plain(input,INPUT))return blocked("INPUT_SHAPE");
 const {offer:o,creator:c,scope:s,nowMs}=input;
 if(!plain(o,OFFER)||!plain(c,CREATOR)||!plain(s,SCOPE))return blocked("SHAPE_INVALID");
 if(![o.offerId,o.tenantId,c.creatorId,c.tenantId,s.tenantId,o.category].every(id)||!HASH.test(o.termsFingerprint))return blocked("IDENTITY_INVALID");
 if(!n(o.netMinor)||!n(o.durationMinutes)||!n(o.deadlineMs)||!n(c.minimumNetMinor)||!n(c.maximumDurationMinutes)||!n(c.availableUntilMs)||!n(nowMs))return blocked("NUMERIC_INVALID");
 if(!CUR.test(o.currency)||!uniqueList(o.requiredSkills,SKILL,30)||!uniqueList(c.verifiedSkills,SKILL,100)||!uniqueList(c.currencies,CUR,20)||!uniqueList(c.categoryIds,ID,50))return blocked("PROFILE_OR_OFFER_INVALID");
 if(o.status!=="published"||o.visibility!=="public")return blocked("OFFER_NOT_PUBLIC");
 if(c.discoverable!==true)return blocked("CREATOR_NOT_DISCOVERABLE");
 if(s.tenantId!==o.tenantId||s.tenantId!==c.tenantId)return blocked("TENANT_SCOPE_MISMATCH");
 const reasons=[];
 if(nowMs>=o.deadlineMs)reasons.push("OFFER_EXPIRED");
 if(nowMs>=c.availableUntilMs)reasons.push("CREATOR_UNAVAILABLE");
 if(!c.currencies.includes(o.currency))reasons.push("CURRENCY_UNSUPPORTED");
 if(o.netMinor<c.minimumNetMinor)reasons.push("NET_BELOW_CREATOR_MINIMUM");
 if(o.durationMinutes>c.maximumDurationMinutes)reasons.push("DURATION_TOO_LONG");
 if(!c.categoryIds.includes(o.category))reasons.push("CATEGORY_MISMATCH");
 const missingSkills=o.requiredSkills.filter(skill=>!c.verifiedSkills.includes(skill));
 if(missingSkills.length)reasons.push("VERIFIED_SKILLS_MISSING");
 if(reasons.length)return {outcome:"not_eligible",creatorId:c.creatorId,offerId:o.offerId,reasons};
 return {outcome:"eligible",creatorId:c.creatorId,offerId:o.offerId,tenantId:o.tenantId,eligibilityReasons:["currency_match","net_meets_minimum","duration_within_limit","category_match","all_required_skills_verified"],ranked:false,score:null,profileDisclosure:false,executionAllowed:false,paymentAuthorized:false};
}
export function creatorOpportunityMatch(input){try{return unsafe(input)}catch{return blocked("UNSAFE_INPUT")}}
