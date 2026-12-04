/** ORBIT tool-request intake preflight; pure, non-persisting and non-agentic. */
const INPUT=["scope","request","actor","quota","existingIdempotency","nowMs"];
const SCOPE=["tenantId","actorId","purpose"];
const REQUEST=["text","inputMode","context","reuseConsent","idempotencyKey","requestFingerprint","submittedAtMs"];
const CONTEXT=["vertical","desiredOutcome","constraints","availabilityMinutes"];
const ACTOR=["actorId","tenantId","role","authenticationStatus","issuedAtMs","expiresAtMs","revocationCheckedAtMs","fingerprint"];
const QUOTA=["windowStartedAtMs","windowEndsAtMs","requestsUsed","requestsLimit","dailyUnitsUsed","dailyUnitsLimit","lastRequestAtMs"];
const EXISTING=["tenantId","actorId","idempotencyKey","requestFingerprint","requestId","status","createdAtMs","expiresAtMs"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;const HASH=/^[a-f0-9]{64}$/;const CONTROL=/[\u0000-\u001f\u007f]/u;
const STATUSES=new Set(["received","triage","discovery","existing_solution","workflow_composition","clarification_needed","candidate_gap","product_spec","approved_prototype","sandbox_build","tests","security_review","preview","release_review","available","withdrawn","rejected","blocked","paused","retired"]);
const CONSENT=new Set(["ask_before_reusing","allow_reuse","deny_reuse"]);
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
function dense(a,max){try{if(!Array.isArray(a)||Object.getPrototypeOf(a)!==Array.prototype||a.length>max)return false;const own=Reflect.ownKeys(a);if(own.length!==a.length+1||!own.includes("length"))return false;for(let i=0;i<a.length;i++){if(!own.includes(String(i)))return false;const d=Object.getOwnPropertyDescriptor(a,String(i));if(!d||!Object.hasOwn(d,"value")||!d.enumerable)return false}return true}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);const hash=v=>typeof v==="string"&&HASH.test(v);const n=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {scope:s,request:q,actor:a,quota:b,existingIdempotency:old,nowMs}=x;
 if(!exact(s,SCOPE)||!exact(q,REQUEST)||!exact(q.context,CONTEXT)||!exact(a,ACTOR)||!exact(b,QUOTA))return blocked("SHAPE_INVALID");
 if(![s.tenantId,s.actorId,q.idempotencyKey,a.actorId,a.tenantId].every(id)||!hash(q.requestFingerprint)||![q.submittedAtMs,a.issuedAtMs,a.expiresAtMs,a.revocationCheckedAtMs,b.windowStartedAtMs,b.windowEndsAtMs,b.requestsUsed,b.requestsLimit,b.dailyUnitsUsed,b.dailyUnitsLimit,nowMs].every(n)||b.lastRequestAtMs!==null&&!n(b.lastRequestAtMs))return blocked("VALUE_INVALID");
 if(s.purpose!=="orbit_tool_request_intake_preflight"||s.actorId!==a.actorId||s.tenantId!==a.tenantId||a.role!=="creator")return blocked("SCOPE_MISMATCH");
 if(a.authenticationStatus!=="authenticated"||a.expiresAtMs<=nowMs||a.issuedAtMs>nowMs||a.revocationCheckedAtMs>nowMs||a.revocationCheckedAtMs<a.issuedAtMs||nowMs-a.issuedAtMs>300000||nowMs-a.revocationCheckedAtMs>300000)return blocked("IDENTITY_STALE");
 if(q.submittedAtMs>nowMs)return blocked("REQUEST_TIME_INVALID");
 if(!["text","voice_transcript"].includes(q.inputMode)||!CONSENT.has(q.reuseConsent))return blocked("REQUEST_POLICY_INVALID");
 if(typeof q.text!=="string")return blocked("REQUEST_TEXT_INVALID");
 const normalized=q.text.normalize("NFKC").trim();
 if(normalized.length<10||normalized.length>4000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(normalized))return blocked("REQUEST_TEXT_BOUNDS");
 const vertical=typeof q.context.vertical==="string"?q.context.vertical.normalize("NFKC").trim():"";const desiredOutcome=typeof q.context.desiredOutcome==="string"?q.context.desiredOutcome.normalize("NFKC").trim():"";
 if(vertical.length<2||vertical.length>40||CONTROL.test(vertical)||desiredOutcome.length<5||desiredOutcome.length>200||CONTROL.test(desiredOutcome)||!dense(q.context.constraints,8)||!n(q.context.availabilityMinutes)||q.context.availabilityMinutes>10080)return blocked("CONTEXT_INVALID");
 const seen=new Set();for(const constraint of q.context.constraints){if(typeof constraint!=="string")return blocked("CONTEXT_INVALID");const normalized=constraint.normalize("NFKC").trim();if(normalized.length<1||normalized.length>80||CONTROL.test(normalized)||seen.has(normalized))return blocked("CONTEXT_INVALID");seen.add(normalized)}
 if(old!==null){
  if(!exact(old,EXISTING))return blocked("EXISTING_RECORD_INVALID");
  if(!id(old.tenantId)||!id(old.actorId)||!id(old.idempotencyKey)||!hash(old.requestFingerprint)||!id(old.requestId)||!STATUSES.has(old.status)||![old.createdAtMs,old.expiresAtMs].every(n)||old.createdAtMs>nowMs||old.expiresAtMs<=old.createdAtMs)return blocked("EXISTING_RECORD_INVALID");
  if(old.tenantId!==s.tenantId||old.actorId!==s.actorId||old.idempotencyKey!==q.idempotencyKey)return blocked("IDEMPOTENCY_SCOPE_CONFLICT");
  if(old.expiresAtMs<=nowMs)return blocked("IDEMPOTENCY_RECORD_EXPIRED");
  if(old.requestFingerprint!==q.requestFingerprint)return blocked("IDEMPOTENCY_FINGERPRINT_CONFLICT");
  return {outcome:"idempotent_replay_candidate",preflightValid:true,requestId:old.requestId,requestFingerprint:q.requestFingerprint,idempotencyKey:q.idempotencyKey,reuseConsent:q.reuseConsent,requestTextUntrusted:true,agentInstructionsAccepted:false,recordLookupPerformed:false,absenceVerified:false,replayDisclosureAllowed:false,replayPerformed:false,persistencePerformed:false,agentInvoked:false,buildTriggered:false,executionAllowed:false};
 }
 if(b.windowStartedAtMs>b.windowEndsAtMs||nowMs<b.windowStartedAtMs||nowMs>=b.windowEndsAtMs||b.windowEndsAtMs-b.windowStartedAtMs>86400000)return blocked("QUOTA_WINDOW_INVALID");
 if(b.requestsLimit<1||b.requestsLimit>20||b.dailyUnitsLimit<1||b.dailyUnitsLimit>20||b.requestsUsed>=b.requestsLimit||b.dailyUnitsUsed+1>b.dailyUnitsLimit)return blocked("QUOTA_EXHAUSTED");
 if(b.lastRequestAtMs!==null&&(b.lastRequestAtMs>nowMs||nowMs-b.lastRequestAtMs<5000))return blocked("COOLDOWN");
 return {outcome:"request_submission_candidate",preflightValid:true,requestFingerprint:q.requestFingerprint,idempotencyKey:q.idempotencyKey,reuseConsent:q.reuseConsent,normalizedTextLength:normalized.length,requestTextUntrusted:true,agentInstructionsAccepted:false,existingRecordLookupPerformed:false,absenceVerified:false,quotaSnapshotAuthoritativelyVerified:false,quotaReservationPerformed:false,persistencePerformed:false,agentInvoked:false,buildTriggered:false,executionAllowed:false};
}
export function orbitToolRequestIntakePreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
