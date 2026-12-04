const OFFER_KEYS = ["offerId", "grossMinor", "platformFeeMinor", "creatorCostMinor", "currency", "durationMinutes", "deadlineMs", "postedAtMs", "requiredSkills", "deliverableCount", "paymentTerms", "riskDisclosure", "earningsGuaranteed", "manipulativeUrgency"];
const POLICY_KEYS = ["allowedCurrencies", "maxFeeBps", "minNetMinor", "maxDurationMinutes", "maxDeliverables", "maxSkillCount", "maxAgeMs"];

function readRecord(value, keys) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  try {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return null;
    const own = Reflect.ownKeys(value);
    if (own.some(key => typeof key !== "string" || !keys.includes(key))) return null;
    const output = Object.create(null);
    for (const key of own) {
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !Object.hasOwn(d, "value") || !d.enumerable) return null;
      output[key] = d.value;
    }
    if (own.length !== keys.length || keys.some(key => !Object.hasOwn(output, key))) return null;
    return output;
  } catch { return null; }
}

function readArray(value, max) {
  if (!Array.isArray(value)) return null;
  try {
    const observedLength = value.length;
    const d = Object.getOwnPropertyDescriptor(value, "length");
    if (Object.getPrototypeOf(value) !== Array.prototype || !d || observedLength !== d.value ||
        !Number.isSafeInteger(d.value) || d.value < 0 || d.value > max) return null;
    const keys = Reflect.ownKeys(value);
    if (keys.length !== d.value + 1) return null;
    const output = [];
    for (let i = 0; i < d.value; i++) {
      const item = Object.getOwnPropertyDescriptor(value, String(i));
      if (!item || !Object.hasOwn(item, "value") || !item.enumerable) return null;
      output.push(item.value);
    }
    return output;
  } catch { return null; }
}

const validInt = value => Number.isSafeInteger(value) && value >= 0;
const validText = (value, max = 500) => typeof value === "string" && value.trim().length > 0 && value.length <= max && !/[\u0000-\u001f\u007f]/.test(value);
const invalid = code => ({ outcome: "invalid", code });

export function evaluateCreatorOfferTransparency(input) {
  const root = readRecord(input, ["offer", "policy", "nowMs"]);
  if (!root || !validInt(root.nowMs)) return invalid("INPUT_SHAPE");
  const offer = readRecord(root.offer, OFFER_KEYS);
  const policy = readRecord(root.policy, POLICY_KEYS);
  if (!offer || !policy) return invalid("INPUT_SHAPE");

  const currencies = readArray(policy.allowedCurrencies, 8);
  const skills = readArray(offer.requiredSkills, 20);
  if (!currencies || !skills) return invalid("INPUT_SHAPE");
  if (currencies.some(c => typeof c !== "string" || !/^[A-Z]{3}$/.test(c)) ||
      new Set(currencies).size !== currencies.length ||
      !validInt(policy.maxFeeBps) || policy.maxFeeBps > 10000 ||
      !validInt(policy.minNetMinor) || !validInt(policy.maxDurationMinutes) || policy.maxDurationMinutes < 1 ||
      !validInt(policy.maxDeliverables) || policy.maxDeliverables < 1 ||
      !validInt(policy.maxSkillCount) || policy.maxSkillCount < 1 ||
      !validInt(policy.maxAgeMs) || policy.maxAgeMs < 1) return invalid("POLICY_INVALID");

  if (!validText(offer.offerId, 128) || !validInt(offer.grossMinor) ||
      !validInt(offer.platformFeeMinor) || !validInt(offer.creatorCostMinor) ||
      typeof offer.currency !== "string" || !/^[A-Z]{3}$/.test(offer.currency) ||
      !validInt(offer.durationMinutes) || !validInt(offer.deadlineMs) || !validInt(offer.postedAtMs) ||
      !validInt(offer.deliverableCount) || typeof offer.earningsGuaranteed !== "boolean" ||
      typeof offer.manipulativeUrgency !== "boolean" ||
      typeof offer.paymentTerms !== "string" || offer.paymentTerms.length > 500 ||
      typeof offer.riskDisclosure !== "string" || offer.riskDisclosure.length > 500) return invalid("OFFER_INVALID");

  if (!currencies.includes(offer.currency)) return { outcome: "blocked", codes: ["CURRENCY_NOT_ALLOWED"] };
  if (skills.length > policy.maxSkillCount || skills.some(skill => typeof skill !== "string" || !/^[a-z][a-z0-9_]{1,39}$/.test(skill)) ||
      new Set(skills).size !== skills.length) return invalid("SKILLS_INVALID");
  if (offer.postedAtMs > root.nowMs) return invalid("POSTED_TIME_IN_FUTURE");

  const codes = [];
  if (offer.platformFeeMinor > offer.grossMinor) codes.push("FEE_CAP_EXCEEDED");
  const net = offer.grossMinor - offer.platformFeeMinor - offer.creatorCostMinor;
  if (net <= 0) codes.push("NET_VALUE_NONPOSITIVE");
  if (net > 0 && net < policy.minNetMinor) codes.push("NET_VALUE_TOO_LOW");
  if (offer.durationMinutes < 1 || offer.durationMinutes > policy.maxDurationMinutes) codes.push("DURATION_CAP_EXCEEDED");
  if (offer.deliverableCount < 1 || offer.deliverableCount > policy.maxDeliverables) codes.push("DELIVERABLE_CAP_EXCEEDED");
  if (offer.deadlineMs <= root.nowMs) codes.push("OFFER_EXPIRED");
  if (root.nowMs - offer.postedAtMs > policy.maxAgeMs) codes.push("OFFER_STALE");
  if (offer.earningsGuaranteed) codes.push("EARNINGS_PROMISE_FORBIDDEN");
  if (offer.manipulativeUrgency) codes.push("MANIPULATIVE_URGENCY_FORBIDDEN");
  if (!validText(offer.paymentTerms)) codes.push("PAYMENT_TERMS_REQUIRED");
  if (!validText(offer.riskDisclosure)) codes.push("RISK_DISCLOSURE_REQUIRED");
  const feeProduct = offer.platformFeeMinor * 10000;
  if (!Number.isSafeInteger(feeProduct)) return invalid("FEE_VALUE_OVERFLOW");
  const feeBpsCeiling = offer.grossMinor === 0 ? (offer.platformFeeMinor === 0 ? 0 : Number.MAX_SAFE_INTEGER) : Math.ceil(feeProduct / offer.grossMinor);
  if (feeBpsCeiling > policy.maxFeeBps) codes.push("FEE_CAP_EXCEEDED");
  if (codes.length) return { outcome: "blocked", codes: [...new Set(codes)] };
  const hourlyProduct = net * 60;
  if (!Number.isSafeInteger(hourlyProduct)) return invalid("HOURLY_VALUE_OVERFLOW");
  const estimatedNetHourlyMinor = Math.ceil(hourlyProduct / offer.durationMinutes);
  if (!Number.isSafeInteger(estimatedNetHourlyMinor)) return invalid("HOURLY_VALUE_OVERFLOW");
  return {
    outcome: "discovery_eligible",
    transparentValue: { netMinor: net, feeBpsCeiling, estimatedNetHourlyMinor },
    estimatedOnly: true,
    earningsGuaranteed: false
  };
}
