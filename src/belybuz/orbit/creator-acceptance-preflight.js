const OFFER_KEYS = ["offerId", "creatorId", "tenantId", "status", "version", "currency", "grossMinor", "feeBps", "netMinor", "termsFingerprint", "expiresAtMs"];
const SCOPE_KEYS = ["tenantId", "requesterId"];
const ACTOR_KEYS = ["role", "actorId", "tenantId", "userId"];
const CONSENT_KEYS = ["terms", "netDisclosure", "riskDisclosure", "noGuaranteeAcknowledged"];
// Capture security-sensitive intrinsics once; never dispatch validation through mutable prototypes.
const objectPrototype = Object.prototype;
const getPrototypeOf = Object.getPrototypeOf;
const isArray = Array.isArray;
const ownKeys = Reflect.ownKeys;
const getOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
const hasOwn = Object.hasOwn;
const create = Object.create;
const freeze = Object.freeze;
const isSafeInteger = Number.isSafeInteger;
const ceil = Math.ceil;
const apply = Reflect.apply;
const stringTrim = String.prototype.trim;
const stringCharCodeAt = String.prototype.charCodeAt;
const trim = value => apply(stringTrim, value, []);
const codeAt = (value, index) => apply(stringCharCodeAt, value, [index]);

const validId = value => {
  if (typeof value !== "string" || value.length === 0 || value.length > 128 || trim(value) !== value) return false;
  for (let index = 0; index < value.length; index++) {
    const code = codeAt(value, index);
    if (code <= 32 || code === 127) return false;
  }
  return true;
};
const validInt = value => isSafeInteger(value) && value >= 0;
const validCurrency = value => {
  if (typeof value !== "string" || value.length !== 3) return false;
  for (let index = 0; index < 3; index++) {
    const code = codeAt(value, index);
    if (code < 65 || code > 90) return false;
  }
  return true;
};
const validFingerprint = value => {
  if (typeof value !== "string" || value.length !== 64) return false;
  for (let index = 0; index < 64; index++) {
    const code = codeAt(value, index);
    if (!((code >= 48 && code <= 57) || (code >= 97 && code <= 102) || (code >= 65 && code <= 70))) return false;
  }
  return true;
};

function readRecord(value, keys) {
  if (!value || typeof value !== "object" || isArray(value)) return null;
  try {
    const proto = getPrototypeOf(value);
    if (proto !== objectPrototype && proto !== null) return null;
    const own = ownKeys(value);
    if (own.length !== keys.length) return null;
    const out = create(null);
    for (let keyIndex = 0; keyIndex < own.length; keyIndex++) {
      const key = own[keyIndex];
      if (typeof key !== "string") return null;
      let allowed = false;
      for (let allowedIndex = 0; allowedIndex < keys.length; allowedIndex++) {
        if (keys[allowedIndex] === key) { allowed = true; break; }
      }
      if (!allowed) return null;
      const descriptor = getOwnPropertyDescriptor(value, key);
      if (!descriptor || !hasOwn(descriptor, "value") || !descriptor.enumerable) return null;
      out[key] = descriptor.value;
    }
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex++) {
      if (!hasOwn(out, keys[keyIndex])) return null;
    }
    return out;
  } catch { return null; }
}

const blocked = code => ({ outcome: "blocked", code });

export function creatorAcceptancePreflight(input) {
  const root = readRecord(input, ["offer", "scope", "actor", "consent", "termsFingerprint", "expectedOfferVersion", "requestKey", "nowMs"]);
  if (!root || !hasOwn(root, "offer") || !hasOwn(root, "scope") || !hasOwn(root, "actor") ||
      !hasOwn(root, "consent") || !hasOwn(root, "termsFingerprint") ||
      !hasOwn(root, "expectedOfferVersion") || !hasOwn(root, "requestKey") || !hasOwn(root, "nowMs")) return blocked("SHAPE_INVALID");
  const offer = readRecord(root.offer, OFFER_KEYS);
  const scope = readRecord(root.scope, SCOPE_KEYS);
  const actor = readRecord(root.actor, ACTOR_KEYS);
  const consent = readRecord(root.consent, CONSENT_KEYS);
  if (!offer || !scope || !actor || !consent) return blocked("SHAPE_INVALID");
  if (!validId(offer.offerId) || !validId(offer.creatorId) || !validId(offer.tenantId) ||
      !validId(scope.tenantId) || !validId(scope.requesterId) ||
      !validId(actor.actorId) || !validId(actor.tenantId) || !validId(actor.userId) ||
      actor.role !== "requester" || actor.tenantId !== scope.tenantId ||
      actor.actorId !== scope.requesterId || actor.userId !== scope.requesterId ||
      offer.tenantId !== scope.tenantId) return blocked("SCOPE_OR_ACTOR_DENIED");
  if (scope.requesterId === offer.creatorId) return blocked("SELF_ACCEPTANCE_FORBIDDEN");
  if (offer.status !== "published") return blocked("OFFER_NOT_PUBLISHED");
  if (!isSafeInteger(offer.version) || offer.version < 1 ||
      !isSafeInteger(root.expectedOfferVersion) || root.expectedOfferVersion < 1) return blocked("NUMERIC_INVALID");
  if (offer.version !== root.expectedOfferVersion) return blocked("OFFER_VERSION_CONFLICT");
  if (!validCurrency(offer.currency) || typeof offer.termsFingerprint !== "string" || !validFingerprint(offer.termsFingerprint) ||
      typeof root.termsFingerprint !== "string" || !validFingerprint(root.termsFingerprint)) return blocked("TERMS_INVALID");
  if (root.termsFingerprint !== offer.termsFingerprint) return blocked("TERMS_CHANGED");
  if (!validInt(offer.grossMinor) || !validInt(offer.netMinor) || !validInt(offer.feeBps) ||
      offer.feeBps > 10000 || !validInt(offer.expiresAtMs) || !validInt(root.nowMs)) return blocked("NUMERIC_INVALID");
  if (offer.netMinor <= 0) return blocked("NONPOSITIVE_VALUE");
  if (offer.netMinor > offer.grossMinor) return blocked("TERMS_INVALID");
  const feeMinor = offer.grossMinor - offer.netMinor;
  const feeProduct = feeMinor * 10000;
  if (!isSafeInteger(feeProduct)) return blocked("NUMERIC_INVALID");
  const expectedFeeBps = offer.grossMinor === 0 ? 0 : ceil(feeProduct / offer.grossMinor);
  if (expectedFeeBps !== offer.feeBps) return blocked("FEE_DISCLOSURE_MISMATCH");
  if (root.nowMs >= offer.expiresAtMs) return blocked("OFFER_EXPIRED");
  for (let index = 0; index < CONSENT_KEYS.length; index++) {
    if (consent[CONSENT_KEYS[index]] !== true) return blocked("CONSENT_INCOMPLETE");
  }
  if (!validId(root.requestKey)) return blocked("SHAPE_INVALID");
  return {
    outcome: "eligible_for_separate_acceptance",
    acceptedSnapshot: freeze({ currency: offer.currency, grossMinor: offer.grossMinor, feeMinor, netMinor: offer.netMinor, feeBps: offer.feeBps }),
    executionAllowed: false,
    contractFinalized: false,
    paymentAuthorized: false
  };
}
