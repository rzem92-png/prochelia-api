const OFFER_KEYS = ["offerId", "creatorId", "tenantId", "status", "version", "currency", "grossMinor", "feeBps", "netMinor", "termsFingerprint", "expiresAtMs"];
const SCOPE_KEYS = ["tenantId", "requesterId"];
const ACTOR_KEYS = ["role", "actorId", "tenantId", "userId"];
const CONSENT_KEYS = ["terms", "netDisclosure", "riskDisclosure", "noGuaranteeAcknowledged"];
const FP = /^[a-f0-9]{64}$/i;
const validId = value => typeof value === "string" && value.length > 0 && value.length <= 128 && value.trim() === value && !/[\u0000-\u0020\u007f]/.test(value);
const validInt = value => Number.isSafeInteger(value) && value >= 0;
const validCurrency = value => typeof value === "string" && /^[A-Z]{3}$/.test(value);

function readRecord(value, keys) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  try {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return null;
    const own = Reflect.ownKeys(value);
    if (own.some(key => typeof key !== "string" || !keys.includes(key))) return null;
    const out = Object.create(null);
    for (const key of own) {
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !Object.hasOwn(d, "value") || !d.enumerable) return null;
      out[key] = d.value;
    }
    if (own.length !== keys.length || keys.some(key => !Object.hasOwn(out, key))) return null;
    return out;
  } catch { return null; }
}

const blocked = code => ({ outcome: "blocked", code });

export function creatorAcceptancePreflight(input) {
  const root = readRecord(input, ["offer", "scope", "actor", "consent", "termsFingerprint", "expectedOfferVersion", "requestKey", "nowMs"]);
  if (!root || !Object.hasOwn(root, "offer") || !Object.hasOwn(root, "scope") || !Object.hasOwn(root, "actor") ||
      !Object.hasOwn(root, "consent") || !Object.hasOwn(root, "termsFingerprint") ||
      !Object.hasOwn(root, "expectedOfferVersion") || !Object.hasOwn(root, "requestKey") || !Object.hasOwn(root, "nowMs")) return blocked("SHAPE_INVALID");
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
  if (!Number.isSafeInteger(offer.version) || offer.version < 1 ||
      !Number.isSafeInteger(root.expectedOfferVersion) || root.expectedOfferVersion < 1) return blocked("NUMERIC_INVALID");
  if (offer.version !== root.expectedOfferVersion) return blocked("OFFER_VERSION_CONFLICT");
  if (!validCurrency(offer.currency) || typeof offer.termsFingerprint !== "string" || !FP.test(offer.termsFingerprint) ||
      !validId(root.termsFingerprint) || !FP.test(root.termsFingerprint)) return blocked("TERMS_INVALID");
  if (root.termsFingerprint !== offer.termsFingerprint) return blocked("TERMS_CHANGED");
  if (!validInt(offer.grossMinor) || !validInt(offer.netMinor) || !validInt(offer.feeBps) ||
      offer.feeBps > 10000 || !validInt(offer.expiresAtMs) || !validInt(root.nowMs)) return blocked("NUMERIC_INVALID");
  if (offer.netMinor <= 0) return blocked("NONPOSITIVE_VALUE");
  if (offer.netMinor > offer.grossMinor) return blocked("TERMS_INVALID");
  const feeMinor = offer.grossMinor - offer.netMinor;
  const feeProduct = feeMinor * 10000;
  if (!Number.isSafeInteger(feeProduct)) return blocked("NUMERIC_INVALID");
  const expectedFeeBps = offer.grossMinor === 0 ? 0 : Math.ceil(feeProduct / offer.grossMinor);
  if (expectedFeeBps !== offer.feeBps) return blocked("FEE_DISCLOSURE_MISMATCH");
  if (root.nowMs >= offer.expiresAtMs) return blocked("OFFER_EXPIRED");
  if (Object.values(consent).some(value => value !== true)) return blocked("CONSENT_INCOMPLETE");
  if (!validId(root.requestKey)) return blocked("SHAPE_INVALID");
  return {
    outcome: "eligible_for_separate_acceptance",
    acceptedSnapshot: Object.freeze({
      currency: offer.currency,
      grossMinor: offer.grossMinor,
      feeMinor,
      netMinor: offer.netMinor,
      feeBps: offer.feeBps
    }),
    executionAllowed: false,
    contractFinalized: false,
    paymentAuthorized: false
  };
}
