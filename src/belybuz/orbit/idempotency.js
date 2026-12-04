const MAX_ID = 128;
const KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{9,127}$/;
const FINGERPRINT_PATTERN = /^[a-f0-9]{64}$/i;

function readPlain(value, requiredKeys) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  try {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return null;
    const output = Object.create(null);
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== "string") return null;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !Object.hasOwn(descriptor, "value") || !descriptor.enumerable) return null;
      output[key] = descriptor.value;
    }
    for (const key of requiredKeys) if (!Object.hasOwn(output, key)) return null;
    return output;
  } catch { return null; }
}

function validId(value) {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_ID &&
    value.trim() === value && !/[\u0000-\u0020\u007f]/.test(value);
}

function validScope(scope) {
  const value = readPlain(scope, ["ownerId", "tenantId"]);
  return value && validId(value.ownerId) && validId(value.tenantId)
    ? { ownerId: value.ownerId, tenantId: value.tenantId }
    : null;
}

function validKey(key) {
  return typeof key === "string" && KEY_PATTERN.test(key) && key.trim() === key;
}

function validFingerprint(fingerprint) {
  return typeof fingerprint === "string" && FINGERPRINT_PATTERN.test(fingerprint);
}

export function validateIdempotencyInput(scope, key, fingerprint) {
  const trusted = validScope(scope);
  const errors = [];
  if (!trusted) errors.push("TRUSTED_SCOPE_REQUIRED");
  if (!validKey(key)) errors.push("IDEMPOTENCY_KEY_INVALID");
  if (!validFingerprint(fingerprint)) errors.push("PAYLOAD_FINGERPRINT_INVALID");
  return { ok: errors.length === 0, errors };
}

export function resolveIdempotency(existingRecord, scope, key, fingerprint) {
  const validation = validateIdempotencyInput(scope, key, fingerprint);
  if (!validation.ok) return { outcome: "invalid" };
  if (existingRecord === null || existingRecord === undefined) return { outcome: "create" };
  const existing = readPlain(existingRecord, ["owner_id", "tenant_id", "idempotency_key", "payload_fingerprint", "request_id"]);
  if (!existing ||
      !validId(existing.owner_id) ||
      !validId(existing.tenant_id) ||
      !validKey(existing.idempotency_key) ||
      !validFingerprint(existing.payload_fingerprint) ||
      !validId(existing.request_id)) return { outcome: "invalid_existing_record" };
  const trusted = validScope(scope);
  if (existing.owner_id !== trusted.ownerId || existing.tenant_id !== trusted.tenantId ||
      existing.idempotency_key !== key) return { outcome: "scope_conflict" };
  if (existing.payload_fingerprint !== fingerprint) return { outcome: "conflict" };
  return { outcome: "replay", request_id: existing.request_id };
}
