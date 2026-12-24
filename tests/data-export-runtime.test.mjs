import test from "node:test";
import assert from "node:assert/strict";
import {
  buildProfileDocument,
  decryptExportArtifact,
  encryptionSecretFor,
  encryptExportArtifact,
  handleDataExportJobsRequest,
  normalizeExportRequest,
  processDataExportQueueMessage,
  purgeExpiredExportArtifacts,
  readBoundedJson,
  sha256Hex
} from "../src/data-export-jobs.js";

test("export request normalization is strict and fingerprints canonical intent", async () => {
  const a = await normalizeExportRequest({ format: "json", categories: ["profile"] }, "idempotency-key-0001");
  const b = await normalizeExportRequest({ categories: ["profile"], format: "JSON" }, "idempotency-key-0001");
  assert.equal(a.error, undefined);
  assert.equal(a.fingerprint, b.fingerprint);
  assert.equal((await normalizeExportRequest({ format: "CSV", categories: ["profile"] }, "idempotency-key-0001")).error, "EXPORT_FORMAT_NOT_SUPPORTED");
  assert.equal((await normalizeExportRequest({ format: "JSON", categories: ["profile", "payments"] }, "idempotency-key-0001")).error, "EXPORT_CATEGORY_NOT_SUPPORTED");
  assert.equal((await normalizeExportRequest({ format: "JSON", categories: ["profile"], include_secrets: true }, "idempotency-key-0001")).error, "UNKNOWN_EXPORT_FIELD");
  assert.equal((await normalizeExportRequest({ format: "JSON", categories: ["profile"] }, "short")).error, "IDEMPOTENCY_KEY_REQUIRED");
});

test("streamed request body limit rejects oversized payloads before JSON parsing", async () => {
  const request = new Request("https://worker.example/api/data-exports/jobs", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(4097));
        controller.close();
      }
    }),
    duplex: "half"
  });
  const result = await readBoundedJson(request, 4096);
  assert.equal(result.tooLarge, true);
});

test("encryption key resolver selects historical key versions without falling back incorrectly", () => {
  const oldKey = "old-test-export-key-material-32-bytes-minimum";
  const currentKey = "current-test-export-key-material-32-bytes";
  const ring = { v1: oldKey, v2: currentKey };
  assert.equal(encryptionSecretFor({ EXPORT_ENCRYPTION_KEYS_JSON: JSON.stringify(ring) }, "v1"), oldKey);
  assert.equal(encryptionSecretFor({ EXPORT_ENCRYPTION_KEYS_JSON: JSON.stringify(ring) }, "v2"), currentKey);
  assert.equal(encryptionSecretFor({ EXPORT_ENCRYPTION_KEYS_JSON: JSON.stringify(ring) }, "v3"), null);
  assert.equal(encryptionSecretFor({ EXPORT_ENCRYPTION_KEY_VERSION: "v2", EXPORT_ENCRYPTION_KEY: currentKey }, "v2"), currentKey);
  assert.equal(encryptionSecretFor({ EXPORT_ENCRYPTION_KEY_VERSION: "v2", EXPORT_ENCRYPTION_KEY: currentKey }, "v1"), null);
});

test("profile projection excludes password and authentication secrets", () => {
  const document = JSON.parse(buildProfileDocument({
    id: "user-a",
    role: "CLIENT",
    email: "a@example.invalid",
    first_name: "Test",
    last_name: "User",
    phone: "000",
    password_hash: "must-not-export",
    session_token: "must-not-export",
    reset_token: "must-not-export",
    created_at: "2026-01-01T00:00:00Z"
  }, "2026-12-24T00:00:00.000Z"));
  assert.equal(document.categories.profile.id, "user-a");
  assert.equal(document.categories.profile.email, "a@example.invalid");
  assert.equal(Object.hasOwn(document.categories.profile, "password_hash"), false);
  assert.equal(Object.hasOwn(document.categories.profile, "session_token"), false);
  assert.equal(Object.hasOwn(document.categories.profile, "reset_token"), false);
  assert.ok(document.exclusions.includes("authentication_secrets"));
});

test("AES-256-GCM envelope encrypt/decrypt round-trip and key-version check", async () => {
  const plaintext = JSON.stringify({ private: "personal export", count: 2 });
  const encrypted = await encryptExportArtifact(plaintext, "test-only-export-key-material-32-bytes-minimum", "test-kek-v1");
  assert.notEqual(new TextDecoder().decode(encrypted.bytes), plaintext);
  assert.equal(encrypted.plaintext_sha256, await sha256Hex(plaintext));
  assert.equal(encrypted.plaintext_bytes, new TextEncoder().encode(plaintext).byteLength);
  const decrypted = await decryptExportArtifact(encrypted.bytes, "test-only-export-key-material-32-bytes-minimum");
  assert.equal(decrypted.plaintext, plaintext);
  assert.equal(decrypted.key_version, "test-kek-v1");
  await assert.rejects(() => decryptExportArtifact(encrypted.bytes, "different-test-key-material-32-bytes-minimum"));
});

test("encrypted artifact tampering is detected during authenticated decryption", async () => {
  const encrypted = await encryptExportArtifact("{\"safe\":true}", "test-only-export-key-material-32-bytes-minimum", "test-kek-v1");
  const tampered = encrypted.bytes.slice();
  tampered[tampered.length - 4] ^= 1;
  await assert.rejects(() => decryptExportArtifact(tampered, "test-only-export-key-material-32-bytes-minimum"));
});

test("export API authenticates before exposing runtime configuration", async () => {
  const request = new Request("https://worker.example/api/data-exports/jobs", {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": "idempotency-key-0001" },
    body: JSON.stringify({ format: "JSON", categories: ["profile"] })
  });
  const unauthorized = await handleDataExportJobsRequest(request, {}, null);
  assert.equal(unauthorized.status, 401);
  const authorized = await handleDataExportJobsRequest(request, {}, { user: { id: "user-a" } });
  assert.equal(authorized.status, 503);
  assert.equal((await authorized.json()).error, "EXPORT_RUNTIME_NOT_CONFIGURED");
});

test("token recovery route is recognized but remains disabled until bindings are configured", async () => {
  const response = await handleDataExportJobsRequest(
    new Request("https://worker.example/api/data-exports/jobs/job-a/token", { method: "POST" }),
    {},
    { user: { id: "user-a" } }
  );
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "EXPORT_RUNTIME_NOT_CONFIGURED");
});

test("retention worker is a no-op while export runtime is disabled", async () => {
  const result = await purgeExpiredExportArtifacts({});
  assert.equal(result.ok, false);
  assert.equal(result.skipped, true);
});

test("SHA-256 helper emits a lowercase 64-character digest", async () => {
  const digest = await sha256Hex("BELYBUZ");
  assert.match(digest, /^[0-9a-f]{64}$/);
});

test("unrelated routes are not captured by export handler", async () => {
  const response = await handleDataExportJobsRequest(
    new Request("https://worker.example/api/health"),
    {},
    { user: { id: "user-a" } }
  );
  assert.equal(response, null);
});

test("malformed queue messages are acknowledged and cannot trigger database work", async () => {
  let acked = false;
  const result = await processDataExportQueueMessage({ body: { type: "OTHER" }, ack() { acked = true; } }, {});
  assert.equal(result.error, "INVALID_EXPORT_QUEUE_MESSAGE");
  assert.equal(acked, true);
});

test("queue consumer retries rather than processing when runtime bindings are incomplete", async () => {
  let delay = 0;
  const result = await processDataExportQueueMessage({
    body: { type: "EXPORT_JOB", job_id: "job-a" },
    retry(options) { delay = options.delaySeconds; }
  }, {});
  assert.equal(result.error, "EXPORT_RUNTIME_NOT_CONFIGURED");
  assert.equal(delay, 60);
});
