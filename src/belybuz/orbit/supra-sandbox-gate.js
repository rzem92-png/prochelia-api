/**
 * Pure approval/budget gate for Supra tool-factory sandbox candidates.
 * It never builds, invokes, deploys or releases a tool.
 */
const INPUT=["scope","request","actor","policy","evidence","nowMs"];
const SCOPE=["tenantId","ownerId"];
const REQUEST=["requestId","tenantId","ownerId","status","mode","capabilities","specFingerprint","estimate"];
const ACTOR=["actorId","tenantId","userId","role"];
const POLICY=["mode","allowedCapabilities","maxCostMinor","maxUnits","maxDurationSeconds","currency","reviewMaxAgeMs"];
const EVIDENCE=["reviewerId","specFingerprint","approval","reviewedAtMs","testsPassed","sandboxIsolation","dependencyAudit","privacyReview","securityReview","budgetBounded"];
const AMOUNTS=["costMinor","units","durationSeconds","currency"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/, HASH=/^[a-f0-9]{64}$/, CUR=/^[A-Z]{3}$/, CAP=/^[a-z][a-z0-9_]{0,40}$/;
const SAFE_CAPS=new Set(["text_transform","compute","image_analysis_mock","file_read_mock","public_data_lookup_mock"]);
const invalid=code=>({outcome:"invalid",code});
function plain(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);return own.length===keys.length&&own.every(k=>typeof k==="string"&&keys.includes(k))&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v), n=v=>Number.isSafeInteger(v)&&v>=0;
const amount=v=>plain(v,AMOUNTS)&&n(v.costMinor)&&n(v.units)&&n(v.durationSeconds)&&typeof v.currency==="string"&&CUR.test(v.currency);
function caps(v){return Array.isArray(v)&&v.length>0&&v.length<=12&&v.every(x=>typeof x==="string"&&CAP.test(x))&&new Set(v).size===v.length}
function unsafe(input){
 if(!plain(input,INPUT))return invalid("INPUT_SHAPE");
 const {scope:s,request:r,actor:a,policy:p,evidence:e,nowMs}=input;
 if(!plain(s,SCOPE)||!plain(r,REQUEST)||!plain(a,ACTOR)||!plain(p,POLICY)||!plain(e,EVIDENCE))return invalid("SHAPE_INVALID");
 if(![s.tenantId,s.ownerId,r.requestId,r.tenantId,r.ownerId,a.actorId,a.tenantId,e.reviewerId].every(id)||!amount(r.estimate))return invalid("IDENTITY_OR_ESTIMATE_INVALID");
 if(!HASH.test(r.specFingerprint))return invalid("REQUEST_SPEC_FINGERPRINT_INVALID");
 if(!HASH.test(e.specFingerprint))return invalid("EVIDENCE_SPEC_FINGERPRINT_INVALID");
 if(a.userId!==null&&!id(a.userId))return invalid("ACTOR_USER_INVALID");
 if(!caps(r.capabilities)||!caps(p.allowedCapabilities)||!n(p.maxCostMinor)||!n(p.maxUnits)||!n(p.maxDurationSeconds)||!n(p.reviewMaxAgeMs)||p.reviewMaxAgeMs===0||!CUR.test(p.currency)||!n(nowMs)||!n(e.reviewedAtMs))return invalid("POLICY_OR_EVIDENCE_SHAPE_INVALID");
 if(p.allowedCapabilities.some(c=>!SAFE_CAPS.has(c)))return invalid("POLICY_CAPABILITY_INVALID");
 if(s.tenantId!==r.tenantId||s.ownerId!==r.ownerId||a.tenantId!==s.tenantId)return {outcome:"scope_conflict"};
 if(a.role!=="tool_reviewer"||a.userId!==e.reviewerId)return {outcome:"unauthorized"};
 if(p.mode!=="sandbox"||r.mode!=="sandbox"||r.status!=="approved_for_sandbox"||e.approval!=="SANDBOX_ONLY")return {outcome:"blocked",codes:["SANDBOX_APPROVAL_REQUIRED"]};
 if(e.specFingerprint!==r.specFingerprint)return {outcome:"blocked",codes:["SPEC_FINGERPRINT_MISMATCH"]};
 if(e.reviewedAtMs>nowMs)return invalid("REVIEW_TIME_IN_FUTURE");
 if(nowMs-e.reviewedAtMs>p.reviewMaxAgeMs)return {outcome:"blocked",codes:["REVIEW_STALE"]};
 if(r.estimate.currency!==p.currency)return invalid("CURRENCY_MISMATCH");
 const codes=[];
 if(r.capabilities.some(c=>!SAFE_CAPS.has(c)))codes.push("CAPABILITY_FORBIDDEN");
 if(r.capabilities.some(c=>!p.allowedCapabilities.includes(c)))codes.push("CAPABILITY_NOT_ALLOWLISTED");
 if(r.estimate.costMinor>p.maxCostMinor)codes.push("COST_CAP_EXCEEDED");
 if(r.estimate.units>p.maxUnits)codes.push("UNIT_CAP_EXCEEDED");
 if(r.estimate.durationSeconds>p.maxDurationSeconds)codes.push("DURATION_CAP_EXCEEDED");
 for(const key of ["testsPassed","sandboxIsolation","dependencyAudit","privacyReview","securityReview","budgetBounded"])if(e[key]!==true)codes.push("EVIDENCE_MISSING_"+key.toUpperCase());
 if(codes.length)return {outcome:"blocked",codes:[...new Set(codes)]};
 return {outcome:"sandbox_candidate_approved",requestId:r.requestId,mode:"sandbox",capabilities:[...r.capabilities],executionAllowed:false,releaseEligible:false};
}
export function evaluateSupraSandboxGate(input){try{return unsafe(input)}catch{return invalid("UNSAFE_INPUT")}}
