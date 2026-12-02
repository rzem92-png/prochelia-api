import test from "node:test";
import assert from "node:assert/strict";
import { validateIdempotencyInput, resolveIdempotency } from "../src/belybuz/orbit/idempotency.js";

test("idempotency input requires trusted tenant scope, bounded key and SHA-256 fingerprint", () => {
  assert.deepEqual(validateIdempotencyInput({ ownerId: "u1", tenantId: "t1" }, "key-123456", "a".repeat(64)), { ok: true, errors: [] });
  assert.equal(validateIdempotencyInput({}, "key-123456", "a".repeat(64)).ok, false);
  assert.equal(validateIdempotencyInput({ ownerId: "u1", tenantId: "t1" }, "short", "a".repeat(64)).ok, false);
  assert.equal(validateIdempotencyInput({ ownerId: "u1", tenantId: "t1" }, "key-123456", "not-hash").ok, false);
});

test("idempotency distinguishes create, replay and payload conflict", () => {
  const scope = { ownerId: "u1", tenantId: "t1" };
  const key = "request-123456";
  const fingerprint = "b".repeat(64);
  assert.deepEqual(resolveIdempotency(null, scope, key, fingerprint), { outcome: "create" });
  const record = { owner_id: "u1", tenant_id: "t1", idempotency_key: key, payload_fingerprint: fingerprint, request_id: "req-1" };
  assert.deepEqual(resolveIdempotency(record, scope, key, fingerprint), { outcome: "replay", request_id: "req-1" });
  assert.deepEqual(resolveIdempotency(record, scope, key, "c".repeat(64)), { outcome: "conflict" });
});

test("idempotency scope mismatch never reveals another tenant's request identifier", () => {
  const record = { owner_id: "u2", tenant_id: "t1", idempotency_key: "request-123456", payload_fingerprint: "d".repeat(64), request_id: "private-id" };
  const result = resolveIdempotency(record, { ownerId: "u1", tenantId: "t1" }, "request-123456", "d".repeat(64));
  assert.deepEqual(result, { outcome: "scope_conflict" });
  assert.equal(JSON.stringify(result).includes("private-id"), false);
});

test("idempotency rejects non-plain scope, incomplete or malformed persisted records", () => {
  const scope = { ownerId: "u1", tenantId: "t1" };
  const key = "request-123456";
  const fingerprint = "b".repeat(64);
  assert.deepEqual(resolveIdempotency(null, Object.create(scope), key, fingerprint), { outcome: "invalid" });
  assert.deepEqual(resolveIdempotency({ ...scope, idempotency_key: key }, scope, key, fingerprint), { outcome: "invalid_existing_record" });
  const base = { owner_id: "u1", tenant_id: "t1", idempotency_key: key, payload_fingerprint: fingerprint, request_id: "req-1" };
  for (const bad of [
    { ...base, request_id: "x".repeat(129) },
    { ...base, idempotency_key: "bad key" },
    { ...base, tenant_id: " t1 " }
  ]) assert.deepEqual(resolveIdempotency(bad, scope, key, fingerprint), { outcome: "invalid_existing_record" });
});

test("idempotency fails closed on throwing getters and proxy traps", () => {
  const key = "request-123456";
  const fingerprint = "b".repeat(64);
  const hostileScope = Object.defineProperty({}, "ownerId", { enumerable: true, get() { throw new Error("blocked"); } });
  assert.deepEqual(resolveIdempotency(null, hostileScope, key, fingerprint), { outcome: "invalid" });
  const hostileRecord = Object.defineProperty({
    owner_id: "u1", tenant_id: "t1", idempotency_key: key,
    payload_fingerprint: fingerprint, request_id: "req-1"
  }, "request_id", { enumerable: true, get() { throw new Error("blocked"); } });
  assert.deepEqual(resolveIdempotency(hostileRecord, { ownerId: "u1", tenantId: "t1" }, key, fingerprint), { outcome: "invalid_existing_record" });
  const proxy = new Proxy({}, { ownKeys() { throw new Error("blocked"); } });
  assert.deepEqual(resolveIdempotency(null, proxy, key, fingerprint), { outcome: "invalid" });
});
