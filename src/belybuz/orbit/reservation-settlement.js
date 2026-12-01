/**
 * Pure reservation settlement transition. No storage, authorization, billing, or side effects.
 * Integration must CAS and re-check actor/tenant scope transactionally.
 */
const INPUT=["reservation","scope","actor","action","actual","expectedVersion","nowMs"];
const RECORD=["reservationId","idempotencyKey","fingerprint","tenantId","ownerId","estimate","expiresAtMs","status","version"];
const CONSUMED=[...RECORD,"actual"];
const SCOPE=["tenantId","ownerId"], ACTOR=["role","actorId","tenantId","userId"];
const AMOUNTS=["costMinor","units","durationSeconds","currency"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/, HASH=/^[a-f0-9]{64}$/, CUR=/^[A-Z]{3}$/;
function plain(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const k=Reflect.ownKeys(v);return k.length===keys.length&&k.every(x=>typeof x==="string"&&keys.includes(x))&&keys.every(x=>{const d=Object.getOwnPropertyDescriptor(v,x);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v), n=v=>Number.isSafeInteger(v)&&v>=0;
const amount=v=>plain(v,AMOUNTS)&&n(v.costMinor)&&n(v.units)&&n(v.durationSeconds)&&typeof v.currency==="string"&&CUR.test(v.currency);
const invalid=code=>({outcome:"invalid",code});
function unsafe(input){
 if(!plain(input,INPUT))return invalid("INPUT_SHAPE");
 const {reservation:r,scope:s,actor:a,action,actual,expectedVersion,nowMs}=input;
 if((!plain(r,RECORD)&&!plain(r,CONSUMED))||!plain(s,SCOPE)||!plain(a,ACTOR))return invalid("SHAPE_INVALID");
 if(![r.reservationId,r.idempotencyKey,r.tenantId,r.ownerId,a.actorId,a.tenantId].every(id)||!HASH.test(r.fingerprint)||!amount(r.estimate)||!n(r.expiresAtMs)||!n(r.version))return invalid("RECORD_INVALID");
 if(a.userId!==null&&!id(a.userId))return invalid("ACTOR_USER_INVALID");
 if(r.status==="consumed"&&(!Object.hasOwn(r,"actual")||!amount(r.actual)||r.actual.currency!==r.estimate.currency))return invalid("RECORD_ACTUAL_INVALID");
 if(r.status!=="consumed"&&Object.hasOwn(r,"actual"))return invalid("RECORD_ACTUAL_INVALID");
 if(![s.tenantId,s.ownerId].every(id)||!n(expectedVersion)||!n(nowMs))return invalid("SCOPE_VERSION_TIME_INVALID");
 if(s.tenantId!==r.tenantId||s.ownerId!==r.ownerId||a.tenantId!==s.tenantId)return {outcome:"scope_conflict"};
 if(["consumed","released","expired"].includes(r.status)){
  if(action!==r.status)return {outcome:"conflict",code:"TERMINAL_STATE"};
  const authorizedReplay=r.status==="consumed"
   ? a.role==="usage_meter"&&amount(actual)&&actual.currency===r.estimate.currency&&AMOUNTS.every(k=>actual[k]===r.actual[k])
   : r.status==="released"
    ? a.role==="owner"&&a.actorId===s.ownerId&&a.userId===s.ownerId&&actual===null
    : a.role==="system_expiry"&&actual===null;
  if(!authorizedReplay)return {outcome:"unauthorized_or_replay_invalid"};
  return {outcome:"replay",status:r.status,reservationId:r.reservationId,version:r.version};
 }
 if(r.version!==expectedVersion)return {outcome:"version_conflict",expectedVersion,actualVersion:r.version};
 if(r.status!=="reserved"||!["consumed","released","expired"].includes(action))return invalid("STATUS_OR_ACTION_INVALID");
 if(action==="consumed"){
  if(a.role!=="usage_meter"||!amount(actual)||actual.currency!==r.estimate.currency)return {outcome:"unauthorized_or_actual_invalid"};
 }else if(action==="released"){
  if(a.role!=="owner"||a.actorId!==s.ownerId||a.userId!==s.ownerId)return {outcome:"unauthorized"};
  if(actual!==null)return invalid("RELEASE_ACTUAL_MUST_BE_NULL");
 }else{
  if(a.role!=="system_expiry"||nowMs<r.expiresAtMs)return {outcome:"unauthorized_or_not_expired"};
  if(actual!==null)return invalid("EXPIRY_ACTUAL_MUST_BE_NULL");
 }
 if(r.version===Number.MAX_SAFE_INTEGER)return invalid("VERSION_EXHAUSTED");
 const next={...r,status:action,version:r.version+1};
 if(action==="consumed")next.actual={...actual};
 const overrun=action==="consumed"&&(actual.costMinor>r.estimate.costMinor||actual.units>r.estimate.units||actual.durationSeconds>r.estimate.durationSeconds);
 return {outcome:"transition",reservation:next,event:{type:action,reservationId:r.reservationId,tenantId:r.tenantId,ownerId:r.ownerId,from:"reserved",to:action,version:next.version,overrun},overrun};
}
export function settleReservation(input){try{return unsafe(input)}catch{return invalid("UNSAFE_INPUT")}}
