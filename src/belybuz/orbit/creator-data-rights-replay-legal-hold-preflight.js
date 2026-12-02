/** BELYBUZ CB-007 replay legal-hold gate preflight. Pure and non-authorizing. */
const INPUT=["scope","holdSnapshot","nowMs"];const SCOPE=["tenantId","requestId","decisionId","purpose"];const HOLD=["tenantId","requestId","decisionId","holdStatus","sourceId","sourceVersion","sourceFingerprint","checkedAtMs","expiresAtMs"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;const HASH=/^[a-f0-9]{64}$/;const TIME=v=>Number.isSafeInteger(v)&&v>=0;const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
function evaluate(x){if(!exact(x,INPUT))return blocked("INPUT_SHAPE");const {scope:s,holdSnapshot:h,nowMs}=x;if(!exact(s,SCOPE)||!exact(h,HOLD))return blocked("SHAPE_INVALID");
 if(![s.tenantId,s.requestId,s.decisionId,h.tenantId,h.requestId,h.decisionId,h.sourceId,h.sourceVersion].every(v=>typeof v==="string"&&ID.test(v))||!HASH.test(h.sourceFingerprint)||![h.checkedAtMs,h.expiresAtMs,nowMs].every(TIME))return blocked("VALUE_INVALID");
 if(s.purpose!=="creator_data_rights_replay_legal_hold_preflight")return blocked("PURPOSE_INVALID");
 if(s.tenantId!==h.tenantId||s.requestId!==h.requestId||s.decisionId!==h.decisionId)return blocked("SCOPE_BINDING_INVALID");
 if(h.checkedAtMs>nowMs||h.expiresAtMs<=nowMs||h.expiresAtMs<=h.checkedAtMs)return blocked("HOLD_SNAPSHOT_STALE_OR_INVALID");
 if(h.holdStatus==="active")return {outcome:"legal_hold_active_blocked",preflightValid:false,holdActive:true,disclosureAllowed:false,code:"LEGAL_HOLD_ACTIVE",sourceAuthenticityVerified:false,liveHoldRecheckPerformed:false,storageLookupPerformed:false,replayPerformed:false,disclosurePerformed:false,mutationPerformed:false,executionAllowed:false};
 if(h.holdStatus!=="clear")return blocked("LEGAL_HOLD_STATUS_UNKNOWN_OR_INVALID");
 return {outcome:"legal_hold_clear_candidate",preflightValid:true,holdStatusClearByProvidedSnapshot:true,scopeBound:true,snapshotFreshByProvidedClock:true,sourceAuthenticityVerified:false,liveHoldRecheckPerformed:false,storageLookupPerformed:false,authorizationVerified:false,disclosureAllowed:false,replayPerformed:false,disclosurePerformed:false,mutationPerformed:false,executionAllowed:false};
}
export function creatorDataRightsReplayLegalHoldPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
