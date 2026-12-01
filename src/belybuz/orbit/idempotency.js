/**
 * Pure ORBIT request idempotency decision helper.
 * Persistence must enforce atomic uniqueness on (tenant_id, owner_id, idempotency_key).
 * This module does not claim to prevent races without that database constraint.
 */
const KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;
const FINGERPRINT_PATTERN = /^[a-f0-9]{64}$/;

function isPlainRecord(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  try {
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  } catch {
    return false;
  }
}

function boundedIdentifier(value) {
  return typeof value === "string" && value.trim().length > 0 &&
    value.length <= 128 && value === value.trim();
}

function boundedScope(scope) {
  try {
    return Boolean(isPlainRecord(scope) &&
      boundedIdentifier(scope.ownerId) && boundedIdentifier(scope.tenantId));
  } catch {
    return false;
  }
}

function validStoredRecord(existing) {
  try {
    return isPlainRecord(existing) &&
      boundedIdentifier(existing.owner_id) &&
      boundedIdentifier(existing.tenant_id) &&
      typeof existing.idempotency_key === "string" && KEY_PATTERN.test(existing.idempotency_key) &&
      typeof existing.payload_fingerprint === "string" && FINGERPRINT_PATTERN.test(existing.payload_fingerprint) &&
      boundedIdentifier(existing.request_id);
  } catch {
    return false;
  }
}

export function validateIdempotencyInput(scope, key, fingerprint) {
  const errors = [];
  if (!boundedScope(scope)) errors.push("TRUSTED_SCOPE_REQUIRED");
  if (typeof key !== "string" || !KEY_PATTERN.test(key)) errors.push("INVALID_IDEMPOTENCY_KEY");
  if (typeof fingerprint !== "string" || !FINGERPRINT_PATTERN.test(fingerprint)) errors.push("INVALID_PAYLOAD_FINGERPRINT");
  return { ok: errors.length === 0, errors };
}

/**
 * existing is a record loaded by a trusted scoped lookup.
 * Never return its payload from this helper; callers must enforce auth before replaying.
 */
export function resolveIdempotency(existing, scope, key, fingerprint) {
  const validation = validateIdempotencyInput(scope, key, fingerprint);
  if (!validation.ok) return { outcome: "invalid", errors: validation.errors };
  if (!existing) return { outcome: "create", scope: Object.freeze({ ownerId: scope.ownerId.trim(), tenantId: scope.tenantId.trim() }), key, fingerprint };
  if (!validStoredRecord(existing)) return { outcome: "invalid_existing_record" };
  if (existing.owner_id !== scope.ownerId.trim() || existing.tenant_id !== scope.tenantId.trim() || existing.idempotency_key !== key) {
    return { outcome: "scope_conflict" };
  }
  if (existing.payload_fingerprint !== fingerprint) return { outcome: "conflict" };
  return { outcome: "replay", request_id: existing.request_id };
}
