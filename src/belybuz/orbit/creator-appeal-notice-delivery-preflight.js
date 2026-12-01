/** BELYBUZ ORBIT appeal notice delivery safety preflight; no dispatch. */
const INPUT=["notice","recipient","delivery","scope","nowMs"];
const NOTICE=["noticeId","appealId","decisionId","creatorId","tenantId","decisionVersion","decisionFingerprint","contentFingerprint","channel","locale","status","createdAtMs","expiresAtMs"];
const RECIPIENT=["userId","creatorId","tenantId","status","notificationConsent","preferredChannel","recipientFingerprint"];
const DELIVERY=["deliveryId","noticeId","creatorId","tenantId","channel","idempotencyFingerprint","attemptNumber","attemptCount","state","requestedAtMs","expiresAtMs"];
const SCOPE=["noticeId","creatorId","tenantId","purpose"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const CHANNELS=new Set(["in_app"]);
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const hash=v=>typeof v==="string"&&HASH.test(v);
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {notice:n,recipient:r,delivery:d,scope:s,nowMs}=x;
 if(!exact(n,NOTICE)||!exact(r,RECIPIENT)||!exact(d,DELIVERY)||!exact(s,SCOPE))return blocked("SHAPE_INVALID");
 const ids=[n.noticeId,n.appealId,n.decisionId,n.creatorId,n.tenantId,n.decisionVersion,n.channel,n.locale,r.userId,r.creatorId,r.tenantId,r.preferredChannel,s.noticeId,s.creatorId,s.tenantId,d.deliveryId,d.noticeId,d.creatorId,d.tenantId,d.channel];
 const hashes=[n.decisionFingerprint,n.contentFingerprint,r.recipientFingerprint,d.idempotencyFingerprint];
 const times=[n.createdAtMs,n.expiresAtMs,d.requestedAtMs,d.expiresAtMs,nowMs];
 if(!ids.every(id)||!hashes.every(hash)||!times.every(time)||!Number.isInteger(d.attemptNumber)||!Number.isInteger(d.attemptCount))return blocked("IDENTITY_TIME_OR_FINGERPRINT_INVALID");
 if(n.status!=="prepared"||n.expiresAtMs<=nowMs||!CHANNELS.has(n.channel))return blocked("NOTICE_NOT_CURRENT_OR_DISPATCHABLE");
 if(r.status!=="active"||r.notificationConsent!==true||r.userId!==r.creatorId||r.creatorId!==n.creatorId||r.tenantId!==n.tenantId||r.preferredChannel!==n.channel)return blocked("RECIPIENT_OR_CONSENT_INVALID");
 if(s.noticeId!==n.noticeId||s.creatorId!==n.creatorId||s.tenantId!==n.tenantId||s.purpose!=="creator_appeal_notice_delivery_preflight")return blocked("SCOPE_MISMATCH");
 if(d.noticeId!==n.noticeId||d.creatorId!==n.creatorId||d.tenantId!==n.tenantId||d.channel!==n.channel||d.requestedAtMs>nowMs||d.requestedAtMs<n.createdAtMs||d.expiresAtMs<=nowMs||d.expiresAtMs<=d.requestedAtMs||d.expiresAtMs>d.requestedAtMs+5*60*1000||d.expiresAtMs>n.expiresAtMs)return blocked("DELIVERY_REQUEST_BINDING_OR_WINDOW_INVALID");
 if(d.state!=="not_started"&&d.state!=="retry_pending")return blocked("DELIVERY_STATE_NOT_RETRYABLE");
 if(d.attemptCount<0||d.attemptCount>2||d.attemptNumber!==d.attemptCount+1||d.attemptNumber>3)return blocked("DELIVERY_ATTEMPT_LIMIT_OR_SEQUENCE_INVALID");
 return {outcome:"appeal_notice_delivery_preflight_valid",preflightValid:true,deliveryId:d.deliveryId,attemptNumber:d.attemptNumber,idempotencyVerified:false,recipientVerified:false,consentRechecked:false,dispatchAllowed:false,deliveryStarted:false,notificationSent:false,paymentAuthorized:false,executionAllowed:false};
}
export function creatorAppealNoticeDeliveryPreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
