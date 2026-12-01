/**
 * ORBIT discovery query safety + budget preflight.
 * It validates a query and budget snapshot only; no search, ranking, matching or profiling.
 */
const INPUT=["query","scope","actor","budget","nowMs"];
const QUERY=["text","filters","requestId"];
const SCOPE=["tenantId","purpose"];
const ACTOR=["role","actorId","userId","tenantId"];
const BUDGET=["windowStartedAtMs","windowEndsAtMs","requestsUsed","requestsLimit","dailyUnitsUsed","dailyUnitsLimit","lastRequestAtMs"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const sensitiveFilterKeys=new Set(["age","birthdate","birthday","ethnicity","race","religion","sexual_orientation","health","disability","politics","gender_identity","nationality","immigration_status"]);
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const n=v=>Number.isSafeInteger(v)&&v>=0;
function evaluate(input){
 if(!exact(input,INPUT))return blocked("INPUT_SHAPE");
 const {query:q,scope:s,actor:a,budget:b,nowMs}=input;
 if(!exact(q,QUERY)||!exact(s,SCOPE)||!exact(a,ACTOR)||!exact(b,BUDGET))return blocked("SHAPE_INVALID");
 if(![s.tenantId,a.actorId,a.userId,a.tenantId,q.requestId].every(v=>typeof v==="string"&&ID.test(v)))return blocked("IDENTITY_INVALID");
 if(s.purpose!=="opportunity_discovery"||a.tenantId!==s.tenantId)return blocked("SCOPE_MISMATCH");
 if(a.role!=="creator"||a.actorId!==a.userId)return blocked("ACTOR_INVALID");
 if(typeof q.text!=="string")return blocked("QUERY_INVALID");
 const text=q.text.trim().normalize("NFKC");
 if(text.length<2||text.length>80||/[\u0000-\u001f\u007f]/u.test(text))return blocked("QUERY_LENGTH_OR_CONTROL");
 const terms=text.split(/\s+/u);
 if(terms.length>8)return blocked("QUERY_TOO_COMPLEX");
 if(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/iu.test(text)||/(?:\+?\d[\s().-]*){8,}/u.test(text))return blocked("PERSONAL_CONTACT_DATA");
 if(!Array.isArray(q.filters)||q.filters.length>8)return blocked("FILTERS_INVALID");
 const seen=new Set();
 for(const f of q.filters){if(!exact(f,["key","value"])||typeof f.key!=="string"||!ID.test(f.key)||typeof f.value!=="string"||f.value.length>64)return blocked("FILTERS_INVALID");const key=f.key.toLowerCase();if(sensitiveFilterKeys.has(key)||seen.has(key))return blocked("FILTER_NOT_ALLOWED");seen.add(key)}
 if(![b.windowStartedAtMs,b.windowEndsAtMs,b.requestsUsed,b.requestsLimit,b.dailyUnitsUsed,b.dailyUnitsLimit,nowMs].every(n)||b.lastRequestAtMs!==null&&!n(b.lastRequestAtMs))return blocked("BUDGET_INVALID");
 if(b.windowStartedAtMs>b.windowEndsAtMs||nowMs<b.windowStartedAtMs||nowMs>=b.windowEndsAtMs)return blocked("BUDGET_WINDOW_INVALID");
 if(b.requestsLimit===0||b.dailyUnitsLimit===0||b.requestsUsed>=b.requestsLimit||b.dailyUnitsUsed>=b.dailyUnitsLimit)return blocked("QUOTA_EXHAUSTED");
 if(b.lastRequestAtMs!==null&&(b.lastRequestAtMs>nowMs||nowMs-b.lastRequestAtMs<1000))return blocked("COOLDOWN");
 return {outcome:"query_preflight_valid",requestId:q.requestId,tenantId:s.tenantId,purpose:s.purpose,normalizedQuery:text,filters:q.filters.map(f=>({key:f.key,value:f.value})),estimatedUnits:1,profileDisclosure:false,searchExecuted:false,rankingAllowed:false,matchingAllowed:false,executionAllowed:false};
}
export function creatorDiscoveryQuerySafety(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
