/**
 * Pure creator-offer transparency and discovery eligibility guard.
 * Values are estimates, not earnings promises; no ranking, payment or execution occurs.
 */
const INPUT=["offer","policy","nowMs"];
const OFFER=["offerId","grossMinor","platformFeeMinor","creatorCostMinor","currency","durationMinutes","deadlineMs","postedAtMs","requiredSkills","deliverableCount","paymentTerms","riskDisclosure","earningsGuaranteed","manipulativeUrgency"];
const POLICY=["allowedCurrencies","maxFeeBps","minNetMinor","maxDurationMinutes","maxDeliverables","maxSkillCount","maxAgeMs"];
const ID=/^[A-Za-z0-9._:-]{1,128}$/, CUR=/^[A-Z]{3}$/, SKILL=/^[a-z][a-z0-9_]{0,40}$/;\nconst MAX_SKILLS=12, MAX_CURRENCIES=10;
const invalid=code=>({outcome:"invalid",code});
function plain(v,keys){try{if(!v||typeof v!=="object"||Array.isArray(v))return false;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)return false;const own=Reflect.ownKeys(v);return own.length===keys.length&&own.every(k=>typeof k==="string"&&keys.includes(k))&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value")&&d.enumerable})}catch{return false}}
const id=v=>typeof v==="string"&&ID.test(v), n=v=>Number.isSafeInteger(v)&&v>=0;
function skills(v,max){return Array.isArray(v)&&v.length<=MAX_SKILLS&&max<=MAX_SKILLS&&v.length<=max&&v.every(x=>typeof x==="string"&&SKILL.test(x))&&new Set(v).size===v.length}
function unsafe(input){
 if(!plain(input,INPUT))return invalid("INPUT_SHAPE");
 const {offer:o,policy:p,nowMs}=input;
 if(!plain(o,OFFER)||!plain(p,POLICY))return invalid("SHAPE_INVALID");
 if(!id(o.offerId)||!n(o.grossMinor)||o.grossMinor===0||!n(o.platformFeeMinor)||!n(o.creatorCostMinor)||!CUR.test(o.currency)||!n(o.durationMinutes)||o.durationMinutes===0||!n(o.deadlineMs)||!n(o.postedAtMs)||!n(o.deliverableCount)||!n(nowMs)||typeof o.earningsGuaranteed!=="boolean"||typeof o.manipulativeUrgency!=="boolean")return invalid("OFFER_INVALID");
 if(!Array.isArray(p.allowedCurrencies)||p.allowedCurrencies.length===0||p.allowedCurrencies.length>MAX_CURRENCIES||p.allowedCurrencies.some(c=>typeof c!=="string"||!CUR.test(c))||new Set(p.allowedCurrencies).size!==p.allowedCurrencies.length||!n(p.maxFeeBps)||p.maxFeeBps>10000||!n(p.minNetMinor)||!n(p.maxDurationMinutes)||p.maxDurationMinutes===0||!n(p.maxDeliverables)||p.maxDeliverables===0||!n(p.maxSkillCount)||p.maxSkillCount>MAX_SKILLS||!n(p.maxAgeMs)||p.maxAgeMs===0)return invalid("POLICY_INVALID");
 if(!skills(o.requiredSkills,p.maxSkillCount))return invalid("SKILLS_INVALID");
 if(typeof o.paymentTerms!=="string"||o.paymentTerms.length>500||typeof o.riskDisclosure!=="string"||o.riskDisclosure.length>500)return invalid("DISCLOSURE_SHAPE_INVALID");
 if(!p.allowedCurrencies.includes(o.currency))return {outcome:"blocked",codes:["CURRENCY_NOT_ALLOWED"]};
 if(o.platformFeeMinor>o.grossMinor||o.creatorCostMinor>=o.grossMinor-o.platformFeeMinor)return {outcome:"blocked",codes:["NET_VALUE_NONPOSITIVE"]};
 const net=o.grossMinor-o.platformFeeMinor-o.creatorCostMinor;
 const feeBpsCeiling=Number((BigInt(o.platformFeeMinor)*10000n+BigInt(o.grossMinor)-1n)/BigInt(o.grossMinor));
 const hourlyBig=BigInt(net)*60n/BigInt(o.durationMinutes);
 if(hourlyBig>BigInt(Number.MAX_SAFE_INTEGER))return invalid("HOURLY_VALUE_OVERFLOW");
 const codes=[];
 if(BigInt(o.platformFeeMinor)*10000n>BigInt(o.grossMinor)*BigInt(p.maxFeeBps))codes.push("FEE_CAP_EXCEEDED");
 if(net<p.minNetMinor)codes.push("NET_VALUE_TOO_LOW");
 if(o.durationMinutes>p.maxDurationMinutes)codes.push("DURATION_CAP_EXCEEDED");
 if(o.deliverableCount===0||o.deliverableCount>p.maxDeliverables)codes.push("DELIVERABLE_CAP_EXCEEDED");
 if(o.deadlineMs<=nowMs)codes.push("OFFER_EXPIRED");
 if(o.postedAtMs>nowMs)return invalid("POSTED_TIME_IN_FUTURE");
 if(nowMs-o.postedAtMs>p.maxAgeMs)codes.push("OFFER_STALE");
 if(o.earningsGuaranteed)codes.push("EARNINGS_PROMISE_FORBIDDEN");
 if(o.manipulativeUrgency)codes.push("MANIPULATIVE_URGENCY_FORBIDDEN");
 if(o.riskDisclosure.trim().length===0)codes.push("RISK_DISCLOSURE_REQUIRED");
 if(o.paymentTerms.trim().length===0)codes.push("PAYMENT_TERMS_REQUIRED");
 if(codes.length)return {outcome:"blocked",codes:[...new Set(codes)]};
 return {outcome:"discovery_eligible",offerId:o.offerId,estimatedOnly:true,earningsGuaranteed:false,transparentValue:{grossMinor:o.grossMinor,platformFeeMinor:o.platformFeeMinor,creatorCostMinor:o.creatorCostMinor,netMinor:net,feeBpsCeiling,estimatedNetHourlyMinor:Number(hourlyBig),currency:o.currency,durationMinutes:o.durationMinutes,deliverableCount:o.deliverableCount,requiredSkills:[...o.requiredSkills],paymentTerms:o.paymentTerms.trim(),riskDisclosure:o.riskDisclosure.trim()}};
}
export function evaluateCreatorOfferTransparency(input){try{return unsafe(input)}catch{return invalid("UNSAFE_INPUT")}}
