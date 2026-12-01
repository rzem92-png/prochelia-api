/**
 * Pure creator-offer acceptance preflight. No contract signing, payment, storage or side effects.
 * A later integration must bind authenticated requester, scope, immutable offer revision and consent atomically.
 */
const INPUT=["offer","scope","actor","consent","termsFingerprint","expectedOfferVersion","requestKey","nowMs"];
const OFFER=["offerId","creatorId","tenantId","status","version","currency","grossMinor","feeBps","netMinor","termsFingerprint","expiresAtMs"];
const SCOPE=["tenantId","requesterId"];
const ACTOR=["role","actorId","tenantId","userId"];
const CONSENT=["terms","netDisclosure","riskDisclosure","noGuaranteeAcknowledged"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/, HASH=/^[a-f0-9]{64}$/, CUR=/^[A-Z]{3}$/;
function plain(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);return own.length===keys.length&&own.every(k=>typeof k==="string"&&keys.includes(k))&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v), n=v=>Number.isSafeInteger(v)&&v>=0;
const blocked=code=>({outcome:"blocked",code});
function unsafe(input){
 if(!plain(input,INPUT))return blocked("INPUT_SHAPE");
 const {offer:o,scope:s,actor:a,consent:c,termsFingerprint,expectedOfferVersion,requestKey,nowMs}=input;
 if(!plain(o,OFFER)||!plain(s,SCOPE)||!plain(a,ACTOR)||!plain(c,CONSENT))return blocked("SHAPE_INVALID");
 if(![o.offerId,o.creatorId,o.tenantId,s.tenantId,s.requesterId,a.actorId,a.tenantId,a.userId,requestKey].every(id)||!HASH.test(o.termsFingerprint)||!HASH.test(termsFingerprint))return blocked("IDENTITY_OR_FINGERPRINT_INVALID");
 if(!n(o.version)||!n(expectedOfferVersion)||!n(o.expiresAtMs)||!n(nowMs)||!n(o.grossMinor)||!n(o.netMinor)||!n(o.feeBps)||o.feeBps>10000)return blocked("NUMERIC_INVALID");
 if(!CUR.test(o.currency)||o.netMinor>o.grossMinor)return blocked("TERMS_INVALID");
 if(a.role!=="requester"||a.actorId!==s.requesterId||a.userId!==s.requesterId||a.tenantId!==s.tenantId||s.tenantId!==o.tenantId)return blocked("SCOPE_OR_ACTOR_DENIED");\n if(s.requesterId===o.creatorId)return blocked("SELF_ACCEPTANCE_FORBIDDEN");
 if(o.status!=="published")return blocked("OFFER_NOT_PUBLISHED");
 if(o.version!==expectedOfferVersion)return blocked("OFFER_VERSION_CONFLICT");
 if(nowMs>=o.expiresAtMs)return blocked("OFFER_EXPIRED");
 if(termsFingerprint!==o.termsFingerprint)return blocked("TERMS_CHANGED");
 if(o.grossMinor===0||o.netMinor===0)return blocked("NONPOSITIVE_VALUE");
 if(!CONSENT.every(k=>c[k]===true))return blocked("CONSENT_INCOMPLETE");
 const fee=o.grossMinor-o.netMinor;
 if(fee<0)return blocked("NET_VALUE_INVALID");
 const disclosedBps=fee===0?0:Number((BigInt(fee)*10000n+BigInt(o.grossMinor)-1n)/BigInt(o.grossMinor));
 if(disclosedBps!==o.feeBps)return blocked("FEE_DISCLOSURE_MISMATCH");
 return {outcome:"eligible_for_separate_acceptance",offerId:o.offerId,creatorId:o.creatorId,tenantId:o.tenantId,requesterId:s.requesterId,offerVersion:o.version,termsFingerprint:o.termsFingerprint,requestKey,acceptedSnapshot:{currency:o.currency,grossMinor:o.grossMinor,feeMinor:fee,netMinor:o.netMinor,feeBps:o.feeBps},executionAllowed:false,contractFinalized:false,paymentAuthorized:false};
}
export function creatorAcceptancePreflight(input){try{return unsafe(input)}catch{return blocked("UNSAFE_INPUT")}}
