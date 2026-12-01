/** BELYBUZ ORBIT appeal outcome notice minimization preflight; no dispatch. */
const INPUT=["appeal","decision","recipient","scope","notice","nowMs"];
const APPEAL=["appealId","creatorId","tenantId","decisionVersion","status","submittedAtMs","closedAtMs"];
const DECISION=["decisionId","appealId","creatorId","tenantId","decisionVersion","baseDecisionFingerprint","decisionFingerprint","status","outcome","reasonCode","finalizedAtMs"];
const RECIPIENT=["userId","creatorId","tenantId","status","notificationConsent","preferredChannel","locale","recipientFingerprint"];
const SCOPE=["appealId","creatorId","tenantId","purpose"];
const NOTICE=["noticeId","appealId","decisionId","creatorId","tenantId","decisionVersion","decisionFingerprint","outcome","reasonCode","templateId","channel","locale","recipientFingerprint","contentFingerprint","createdAtMs","expiresAtMs","policyVersion"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/;
const HASH=/^[a-f0-9]{64}$/;
const OUTCOMES=new Set(["uphold","overturn","remand"]);
const REASONS=new Set(["evidence_incomplete","evidence_inaccurate","process_violation","new_material_evidence","decision_consistent","other_allowlisted"]);
const CHANNELS=new Set(["in_app"]);
const TEMPLATES=new Set(["appeal_outcome_uphold_v1","appeal_outcome_overturn_v1","appeal_outcome_remand_v1"]);
const blocked=code=>({outcome:"blocked",code});
function exact(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);if(own.length!==keys.length||!own.every(k=>typeof k==="string"&&keys.includes(k)))return false;return keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const hash=v=>typeof v==="string"&&HASH.test(v);
function evaluate(x){
 if(!exact(x,INPUT))return blocked("INPUT_SHAPE");
 const {appeal:a,decision:d,recipient:r,scope:s,notice:n,nowMs}=x;
 if(!exact(a,APPEAL)||!exact(d,DECISION)||!exact(r,RECIPIENT)||!exact(s,SCOPE)||!exact(n,NOTICE))return blocked("SHAPE_INVALID");
 const ids=[a.appealId,a.creatorId,a.tenantId,a.decisionVersion,d.decisionId,d.appealId,d.creatorId,d.tenantId,d.decisionVersion,r.userId,r.creatorId,r.tenantId,s.appealId,s.creatorId,s.tenantId,n.noticeId,n.appealId,n.decisionId,n.creatorId,n.tenantId,n.decisionVersion,n.templateId,n.channel,n.locale,n.policyVersion];
 const hashes=[d.baseDecisionFingerprint,d.decisionFingerprint,r.recipientFingerprint,n.decisionFingerprint,n.recipientFingerprint,n.contentFingerprint];
 const times=[a.submittedAtMs,a.closedAtMs,d.finalizedAtMs,n.createdAtMs,n.expiresAtMs,nowMs];
 if(!ids.every(id)||!hashes.every(hash)||!times.every(time))return blocked("IDENTITY_TIME_OR_FINGERPRINT_INVALID");
 if(a.status!=="closed"||a.closedAtMs>nowMs||a.closedAtMs<d.finalizedAtMs||a.submittedAtMs>d.finalizedAtMs||a.decisionVersion!==d.decisionVersion)return blocked("APPEAL_NOT_CLOSED_OR_CHRONOLOGY_INVALID");
 if(d.status!=="finalized"||d.appealId!==a.appealId||d.creatorId!==a.creatorId||d.tenantId!==a.tenantId||d.decisionVersion!==a.decisionVersion||!OUTCOMES.has(d.outcome)||!REASONS.has(d.reasonCode))return blocked("FINAL_DECISION_BINDING_INVALID");
 if(r.status!=="active"||r.notificationConsent!==true||r.userId!==r.creatorId||r.creatorId!==a.creatorId||r.tenantId!==a.tenantId||!CHANNELS.has(r.preferredChannel))return blocked("RECIPIENT_OR_CONSENT_INVALID");
 if(s.appealId!==a.appealId||s.creatorId!==a.creatorId||s.tenantId!==a.tenantId||s.purpose!=="creator_appeal_outcome_notice_preflight")return blocked("SCOPE_MISMATCH");
 const expectedTemplate=d.outcome==="uphold"?"appeal_outcome_uphold_v1":d.outcome==="overturn"?"appeal_outcome_overturn_v1":"appeal_outcome_remand_v1";
 if(n.appealId!==a.appealId||n.decisionId!==d.decisionId||n.creatorId!==a.creatorId||n.tenantId!==a.tenantId||n.decisionVersion!==a.decisionVersion||n.decisionFingerprint!==d.decisionFingerprint||n.outcome!==d.outcome||n.reasonCode!==d.reasonCode||n.templateId!==expectedTemplate||!TEMPLATES.has(n.templateId)||n.channel!==r.preferredChannel||n.locale!==r.locale||n.recipientFingerprint!==r.recipientFingerprint||n.createdAtMs<d.finalizedAtMs||n.createdAtMs>nowMs||n.expiresAtMs<=nowMs||n.expiresAtMs<=n.createdAtMs||n.expiresAtMs-n.createdAtMs>24*60*60*1000)return blocked("NOTICE_BINDING_OR_WINDOW_INVALID");
 return {outcome:"appeal_outcome_notice_preflight_valid",preflightValid:true,noticeId:n.noticeId,templateId:n.templateId,channel:n.channel,recipientVerified:false,contentRendered:false,notificationQueued:false,notificationSent:false,appealDataDisclosed:false,decisionChanged:false,paymentAuthorized:false,executionAllowed:false};
}
export function creatorAppealOutcomeNoticePreflight(input){try{return evaluate(input)}catch{return blocked("UNSAFE_INPUT")}}
