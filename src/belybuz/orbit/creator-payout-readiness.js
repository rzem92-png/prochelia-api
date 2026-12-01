/**
 * Pure creator-payout readiness gate. It never authorizes or initiates a transfer.
 * All identity, verification, ledger and approval facts must be server-trusted snapshots.
 */
const INPUT=["deal","scope","settlement","risk","approval","actor","nowMs"];
const DEAL=["dealId","tenantId","creatorId","requesterId","status","acceptedSnapshot","completedAtMs"];
const SCOPE=["tenantId","dealId"];
const SNAP=["currency","grossMinor","feeMinor","netMinor","feeBps"];
const SETTLEMENT=["settlementId","dealId","tenantId","creatorId","status","version","currency","grossMinor","feeMinor","netMinor","ledgerFingerprint","idempotencyKey","reconciledAtMs"];
const RISK=["verificationStatus","destinationStatus","disputeStatus","holdFlags","destinationFingerprint"];
const APPROVAL=["reviewId","reviewerId","decision","approved","policyVersion","approvalFingerprint","reviewedAtMs","expiresAtMs"];
const ACTOR=["role","actorId","userId","tenantId"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/, HASH=/^[a-f0-9]{64}$/, CUR=/^[A-Z]{3}$/;
const MAX_REVIEW_AGE_MS=86400000;
function plain(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);return own.length===keys.length&&own.every(k=>typeof k==="string"&&keys.includes(k))&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v), n=v=>Number.isSafeInteger(v)&&v>=0;
const blocked=code=>({outcome:"blocked",code});
function unsafe(input){
 if(!plain(input,INPUT))return blocked("INPUT_SHAPE");
 const {deal:d,scope:s,settlement:t,risk:r,approval:a,actor:x,nowMs}=input;
 if(!plain(d,DEAL)||!plain(s,SCOPE)||!plain(t,SETTLEMENT)||!plain(r,RISK)||!plain(a,APPROVAL)||!plain(x,ACTOR))return blocked("SHAPE_INVALID");
 if(![d.dealId,d.tenantId,d.creatorId,d.requesterId,s.tenantId,s.dealId,t.settlementId,t.dealId,t.tenantId,t.creatorId,t.idempotencyKey,a.reviewId,a.reviewerId,a.policyVersion,x.actorId,x.userId,x.tenantId].every(id)||!HASH.test(t.ledgerFingerprint)||!HASH.test(r.destinationFingerprint)||!HASH.test(a.approvalFingerprint))return blocked("IDENTITY_INVALID");
 if(!n(d.completedAtMs)||!n(t.version)||!n(t.reconciledAtMs)||!n(a.reviewedAtMs)||!n(a.expiresAtMs)||!n(nowMs))return blocked("TIME_OR_VERSION_INVALID");
 if(!plain(d.acceptedSnapshot,SNAP)||!CUR.test(d.acceptedSnapshot.currency)||!n(d.acceptedSnapshot.grossMinor)||!n(d.acceptedSnapshot.feeMinor)||!n(d.acceptedSnapshot.netMinor)||!n(d.acceptedSnapshot.feeBps)||d.acceptedSnapshot.feeBps>10000||!Number.isSafeInteger(d.acceptedSnapshot.feeMinor+d.acceptedSnapshot.netMinor)||d.acceptedSnapshot.grossMinor!==d.acceptedSnapshot.feeMinor+d.acceptedSnapshot.netMinor||d.acceptedSnapshot.grossMinor===0||d.acceptedSnapshot.netMinor===0)return blocked("SNAPSHOT_INVALID");
 const snapshotBps=d.acceptedSnapshot.feeMinor===0?0:Number((BigInt(d.acceptedSnapshot.feeMinor)*10000n+BigInt(d.acceptedSnapshot.grossMinor)-1n)/BigInt(d.acceptedSnapshot.grossMinor));
 if(snapshotBps!==d.acceptedSnapshot.feeBps)return blocked("SNAPSHOT_FEE_INVALID");
 if(!CUR.test(t.currency)||!n(t.grossMinor)||!n(t.feeMinor)||!n(t.netMinor)||!Number.isSafeInteger(t.feeMinor+t.netMinor)||t.grossMinor!==t.feeMinor+t.netMinor)return blocked("SETTLEMENT_AMOUNT_INVALID");
 if(d.status!=="completed"||t.status!=="reconciled")return blocked("DEAL_OR_LEDGER_NOT_RECONCILED");
 if(d.dealId!==t.dealId||d.tenantId!==t.tenantId||d.creatorId!==t.creatorId||s.tenantId!==d.tenantId||s.dealId!==d.dealId||x.tenantId!==d.tenantId)return blocked("SCOPE_MISMATCH");
 const snap=d.acceptedSnapshot;
 if(t.currency!==snap.currency||t.grossMinor!==snap.grossMinor||t.feeMinor!==snap.feeMinor||t.netMinor!==snap.netMinor)return blocked("SETTLEMENT_SNAPSHOT_MISMATCH");
 if(r.verificationStatus!=="verified"||r.destinationStatus!=="verified"||r.disputeStatus!=="none"||!Array.isArray(r.holdFlags)||r.holdFlags.length!==0)return blocked("RISK_HOLD");
 if(x.role!=="finance_reviewer"||x.actorId!==a.reviewerId||x.userId!==a.reviewerId||a.decision!=="approve_payout_review"||a.approved!==true||a.reviewerId===d.creatorId||a.reviewerId===d.requesterId)return blocked("APPROVAL_INVALID");
 if(a.reviewedAtMs>nowMs||a.expiresAtMs<=nowMs||nowMs-a.reviewedAtMs>MAX_REVIEW_AGE_MS)return blocked("APPROVAL_STALE");
 if(t.reconciledAtMs<d.completedAtMs||t.reconciledAtMs>nowMs)return blocked("LEDGER_TIME_INVALID");
 return {outcome:"eligible_for_external_payment_review",settlementId:t.settlementId,dealId:d.dealId,tenantId:d.tenantId,creatorId:d.creatorId,currency:t.currency,grossMinor:t.grossMinor,feeMinor:t.feeMinor,netMinor:t.netMinor,ledgerFingerprint:t.ledgerFingerprint,approvalFingerprint:a.approvalFingerprint,reviewId:a.reviewId,reviewerId:a.reviewerId,reviewValidUntilMs:a.expiresAtMs,transferAuthorized:false,paymentAuthorized:false,executionAllowed:false};
}
export function creatorPayoutReadiness(input){try{return unsafe(input)}catch{return blocked("UNSAFE_INPUT")}}
