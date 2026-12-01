/**
 * Pure guard for the append/replay boundary of a settlement event.
 * Does not write storage; integration must atomically persist reservation+event.
 */
const INPUT=["scope","reservation","events","candidate"];
const SCOPE=["tenantId","ownerId"];
const RESERVATION=["reservationId","tenantId","ownerId","status","version"];
const EVENT=["eventId","reservationId","tenantId","ownerId","version","type","actorRole","actorId","createdAtMs","actual","overrun"];
const AMOUNTS=["costMinor","units","durationSeconds","currency"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/, CUR=/^[A-Z]{3}$/;
function plain(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);return own.length===keys.length&&own.every(k=>typeof k==="string"&&keys.includes(k))&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v), n=v=>Number.isSafeInteger(v)&&v>=0;
const amount=v=>plain(v,AMOUNTS)&&n(v.costMinor)&&n(v.units)&&n(v.durationSeconds)&&typeof v.currency==="string"&&CUR.test(v.currency);
const invalid=code=>({outcome:"invalid",code});
function validateEvent(e){
 if(!plain(e,EVENT))return false;
 if(![e.eventId,e.reservationId,e.tenantId,e.ownerId,e.actorId].every(id)||!n(e.version)||e.version===0||!n(e.createdAtMs)||typeof e.overrun!=="boolean")return false;
 if(e.type==="consumed")return e.actorRole==="usage_meter"&&amount(e.actual);
 if(e.type==="released")return e.actorRole==="owner"&&e.actorId===e.ownerId&&e.actual===null&&e.overrun===false;
 if(e.type==="expired")return e.actorRole==="system_expiry"&&e.actual===null&&e.overrun===false;
 return false;
}
function sameEvent(a,b){return EVENT.every(k=>k==="actual"?a.actual===null&&b.actual===null||amount(a.actual)&&amount(b.actual)&&AMOUNTS.every(x=>a.actual[x]===b.actual[x]):a[k]===b[k])}
function unsafe(input){
 if(!plain(input,INPUT))return invalid("INPUT_SHAPE");
 const {scope:s,reservation:r,events,candidate:c}=input;
 if(!plain(s,SCOPE)||!plain(r,RESERVATION)||!Array.isArray(events)||events.length>1||!validateEvent(c))return invalid("SHAPE_INVALID");
 if(![s.tenantId,s.ownerId,r.reservationId,r.tenantId,r.ownerId].every(id)||!n(r.version))return invalid("SCOPE_OR_RESERVATION_INVALID");
 if(s.tenantId!==r.tenantId||s.ownerId!==r.ownerId)return {outcome:"scope_conflict"};
 if(c.reservationId!==r.reservationId||c.tenantId!==s.tenantId||c.ownerId!==s.ownerId)return {outcome:"scope_conflict"};
 if(r.status!==c.type||r.version!==c.version)return {outcome:"reservation_event_mismatch"};
 if(events.length===0)return {outcome:"append",event:{...c,actual:c.actual===null?null:{...c.actual}}};
 const stored=events[0];
 if(!validateEvent(stored))return invalid("STORED_EVENT_INVALID");
 if(stored.reservationId!==r.reservationId||stored.tenantId!==s.tenantId||stored.ownerId!==s.ownerId)return {outcome:"scope_conflict"};
 if(stored.version!==r.version||stored.type!==r.status)return invalid("STORED_EVENT_RESERVATION_MISMATCH");
 if(sameEvent(stored,c))return {outcome:"replay",eventId:stored.eventId,version:stored.version};
 return {outcome:"conflict",code:"SETTLEMENT_EVENT_ALREADY_EXISTS"};
}
export function evaluateSettlementEventAppend(input){try{return unsafe(input)}catch{return invalid("UNSAFE_INPUT")}}
