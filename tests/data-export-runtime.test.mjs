// Keep V7, Worker and migration acceptance workflows tied to this runtime contract.
import test from "node:test";
import { EXPORT_CATALOGUE, EXPORT_CATALOGUE_VERSION, resolveExportPlan } from "../src/data-export-catalogue.js";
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
function runtimeFixture({ queueFails = false, insertRace = false } = {}) {
  const state = { jobs: new Map(), outbox: new Map(), users: new Map(), objects: new Map(), sent: [], queueFails, insertRace, corruptReadback: false, reads: 0, audit: [], auditFails: false };
  const DB = {
    prepare(sql) {
      const normalized = sql.replace(/\\s+/g, " ").trim();
      const statement = {
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          const v = this.values;
          if (normalized.startsWith("SELECT * FROM data_export_jobs WHERE requester_user_id=")) {
            return [...state.jobs.values()].find(j => j.requester_user_id === v[0] && j.scope_type === "PERSONAL" && j.tenant_id === null && j.idempotency_key === v[1]) || null;
          }
          if (normalized.startsWith("SELECT id FROM data_export_outbox")) {
            return [...state.outbox.values()].find(o => o.job_id === v[0] && o.event_type === "EXPORT_REQUESTED" && o.attempt_count < 10 && (o.status === "PENDING" || (o.status === "LEASED" && o.lease_expires_at < v[1]))) || null;
          }
          if (normalized.startsWith("SELECT status FROM data_export_outbox WHERE id=?")) {
            const o = state.outbox.get(v[0]);
            return o ? { status: o.status } : null;
          }
          if (normalized.startsWith("SELECT status FROM data_export_outbox")) {
            const o = [...state.outbox.values()].find(item => item.job_id === v[0] && item.event_type === "EXPORT_REQUESTED");
            return o ? { status: o.status } : null;
          }
          if (normalized.startsWith("SELECT * FROM data_export_jobs WHERE id=? AND requester_user_id=?")) {
            const j = state.jobs.get(v[0]);
            return j && j.requester_user_id === v[1] && j.scope_type === "PERSONAL" ? j : null;
          }
          if (normalized.startsWith("SELECT * FROM data_export_jobs WHERE id=? AND lease_token_hash=?")) {
            const j = state.jobs.get(v[0]);
            return j && j.lease_token_hash === v[1] && j.status === "RUNNING" ? j : null;
          }
          if (normalized.startsWith("SELECT status,lease_expires_at,artifact_key FROM data_export_jobs")) {
            const j = state.jobs.get(v[0]);
            return j ? { status: j.status, lease_expires_at: j.lease_expires_at, artifact_key: j.artifact_key } : null;
          }
          if (normalized.startsWith("SELECT status,attempt_count,lease_token_hash FROM data_export_jobs")) {
            const j = state.jobs.get(v[0]);
            return j ? { status: j.status, attempt_count: j.attempt_count, lease_token_hash: j.lease_token_hash } : null;
          }
          if (normalized.startsWith("SELECT status,attempt_count,lease_expires_at FROM data_export_jobs")) {
            const j = state.jobs.get(v[0]);
            return j ? { status: j.status, attempt_count: j.attempt_count, lease_expires_at: j.lease_expires_at } : null;
          }
          if (normalized.startsWith("SELECT status,lease_token_hash FROM data_export_jobs")) {
            const j = state.jobs.get(v[0]);
            return j ? { status: j.status, lease_token_hash: j.lease_token_hash } : null;
          }
          if (normalized.startsWith("SELECT status FROM data_export_jobs")) {
            const j = state.jobs.get(v[0]);
            return j ? { status: j.status } : null;
          }
          if (normalized.startsWith("SELECT id,role,email,first_name,last_name,phone,status,created_at,updated_at FROM users")) {
            return state.users.get(v[0]) || null;
          }
          throw new Error("UNIMPLEMENTED_FAKE_D1_FIRST: " + normalized);
        },
        async run() {
          const v = this.values;
          if (normalized.startsWith("INSERT INTO data_export_audit_events")) {
            if (state.auditFails) throw new Error("audit unavailable");
            state.audit.push({ id: v[0], job_id: v[1], event_type: normalized.includes("'DOWNLOAD_AUTHORIZED'") ? "DOWNLOAD_AUTHORIZED" : "PURGE_COMPLETED", metadata_json: v[2] });
            return { meta: { changes: 1 } };
          }
          if (normalized.startsWith("INSERT INTO data_export_jobs")) {
            const [id, requester, subject, idempotency, fingerprint, schemaVersion, categories, tokenHash, expiresAt, purgeAfter] = v;
            if ([...state.jobs.values()].some(j => j.requester_user_id === requester && j.scope_type === "PERSONAL" && j.tenant_id === null && j.idempotency_key === idempotency)) {
              throw new Error("UNIQUE_IDEMPOTENCY_CONFLICT");
            }
            if (state.insertRace) {
              state.insertRace = false;
              const racedId = "raced-export-job";
              state.jobs.set(racedId, {
                id: racedId, requester_user_id: requester, tenant_id: null, scope_type: "PERSONAL", subject_user_id: subject,
                idempotency_key: idempotency, request_fingerprint: fingerprint, schema_version: schemaVersion,
                format: "JSON", categories_json: categories, filters_json: "{}", status: "QUEUED",
                rows_processed: 0, bytes_processed: 0, attempt_count: 0, artifact_key: null, artifact_bytes: null,
                artifact_sha256: null, manifest_json: null, encryption_key_version: null,
                download_token_hash: tokenHash, download_expires_at: null, download_count: 0, max_downloads: 1,
                expires_at: expiresAt, purge_after: purgeAfter, created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(), completed_at: null, lease_token_hash: null, lease_expires_at: null
              });
              state.outbox.set("outbox-" + racedId, { id: "outbox-" + racedId, job_id: racedId, event_type: "EXPORT_REQUESTED", status: "PENDING", attempt_count: 0 });
              throw new Error("SIMULATED_CONCURRENT_IDEMPOTENCY_INSERT");
            }
            state.jobs.set(id, {
              id, requester_user_id: requester, tenant_id: null, scope_type: "PERSONAL", subject_user_id: subject,
              idempotency_key: idempotency, request_fingerprint: fingerprint, schema_version: schemaVersion,
              format: "JSON", categories_json: categories, filters_json: "{}", status: "QUEUED",
              rows_processed: 0, bytes_processed: 0, attempt_count: 0, artifact_key: null, artifact_bytes: null,
              artifact_sha256: null, manifest_json: null, encryption_key_version: null,
              download_token_hash: tokenHash, download_expires_at: null, download_count: 0, max_downloads: 1,
              expires_at: expiresAt, purge_after: purgeAfter, created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(), completed_at: null, lease_token_hash: null, lease_expires_at: null
            });
            const outboxId = "outbox-" + id;
            state.outbox.set(outboxId, { id: outboxId, job_id: id, event_type: "EXPORT_REQUESTED", status: "PENDING", attempt_count: 0 });
            return { meta: { changes: 1 } };
          }
          if (normalized.startsWith("UPDATE data_export_outbox SET status='LEASED'")) {
            const [leaseHash, leaseUntil, id, now] = v;
            const o = state.outbox.get(id);
            if (!o || !(o.status === "PENDING" || (o.status === "LEASED" && o.lease_expires_at < now))) return { meta: { changes: 0 } };
            Object.assign(o, { status: "LEASED", lease_token_hash: leaseHash, lease_expires_at: leaseUntil });
            return { meta: { changes: 1 } };
          }
          if (normalized.startsWith("UPDATE data_export_outbox SET status='PUBLISHED'")) {
            const [id, leaseHash] = v;
            const o = state.outbox.get(id);
            if (!o || o.status !== "LEASED" || o.lease_token_hash !== leaseHash) return { meta: { changes: 0 } };
            Object.assign(o, { status: "PUBLISHED", published_at: new Date().toISOString(), lease_token_hash: null, lease_expires_at: null });
            return { meta: { changes: 1 } };
          }
          if (normalized.startsWith("UPDATE data_export_outbox SET status=CASE")) {
            const [id, leaseHash] = v.slice(-2);
            const o = state.outbox.get(id);
            if (!o || o.status !== "LEASED" || o.lease_token_hash !== leaseHash) return { meta: { changes: 0 } };
            const nextAttempt = o.attempt_count + 1;
            Object.assign(o, { status: nextAttempt >= 10 ? "FAILED" : "PENDING", attempt_count: Math.min(nextAttempt, 10), lease_token_hash: null, lease_expires_at: null });
            return { meta: { changes: 1 } };
          }
          if (normalized.startsWith("UPDATE data_export_jobs SET status='RUNNING'")) {
            const [leaseHash, leaseUntil, id, eligibleAt, now] = v;
            const j = state.jobs.get(id);
            if (!j || j.attempt_count >= 5 ||
                (j.status === "RETRY_WAIT" && j.next_attempt_at && j.next_attempt_at > eligibleAt) ||
                !(["QUEUED", "RETRY_WAIT"].includes(j.status) || (["RUNNING", "FINALIZING"].includes(j.status) && j.lease_expires_at < now))) return { meta: { changes: 0 } };
            Object.assign(j, { status: "RUNNING", artifact_key: null, attempt_count: j.attempt_count + 1, lease_token_hash: leaseHash, lease_expires_at: leaseUntil });
            return { meta: { changes: 1 } };
          }
          if (normalized.startsWith("UPDATE data_export_jobs SET status='FINALIZING'")) {
            const [id, leaseHash] = v;
            const j = state.jobs.get(id);
            if (!j || j.status !== "RUNNING" || j.lease_token_hash !== leaseHash) return { meta: { changes: 0 } };
            j.status = "FINALIZING";
            return { meta: { changes: 1 } };
          }
          if (normalized.startsWith("UPDATE data_export_jobs SET artifact_key=")) {
            const [key, id, leaseHash] = v;
            const j = state.jobs.get(id);
            if (!j || j.status !== "FINALIZING" || j.lease_token_hash !== leaseHash) return { meta: { changes: 0 } };
            j.artifact_key = key;
            return { meta: { changes: 1 } };
          }
          if (normalized.startsWith("UPDATE data_export_jobs SET status='RETRY_WAIT'")) {
            const [nextAttempt, id, leaseHash] = v;
            const j = state.jobs.get(id);
            if (!j || !["RUNNING", "FINALIZING"].includes(j.status) || j.lease_token_hash !== leaseHash) return { meta: { changes: 0 } };
            Object.assign(j, { status: "RETRY_WAIT", artifact_key: null, next_attempt_at: nextAttempt,
              lease_token_hash: null, lease_expires_at: null, error_code: "EXPORT_TEMPORARY_FAILURE" });
            return { meta: { changes: 1 } };
          }
          if (normalized.startsWith("UPDATE data_export_jobs SET status='READY'")) {
            const [key, bytes, sha, manifest, keyVersion, downloadExpires, id, leaseHash] = v;
            const j = state.jobs.get(id);
            if (!j || j.status !== "FINALIZING" || j.lease_token_hash !== leaseHash) return { meta: { changes: 0 } };
            Object.assign(j, { status: "READY", artifact_key: key, artifact_bytes: bytes, artifact_sha256: sha,
              manifest_json: manifest, encryption_key_version: keyVersion, download_expires_at: downloadExpires,
              lease_token_hash: null, lease_expires_at: null, completed_at: new Date().toISOString() });
            return { meta: { changes: 1 } };
          }
          if (normalized.startsWith("UPDATE data_export_jobs SET download_token_hash=")) {
            const [tokenHash, expiry, id, requester] = v;
            const j = state.jobs.get(id);
            if (!j || j.requester_user_id !== requester || !["QUEUED", "RUNNING", "RETRY_WAIT", "FINALIZING", "READY"].includes(j.status)) return { meta: { changes: 0 } };
            Object.assign(j, { download_token_hash: tokenHash, download_expires_at: expiry, download_count: 0 });
            return { meta: { changes: 1 } };
          }
          if (normalized.startsWith("UPDATE data_export_jobs SET download_count=download_count+1")) {
            const [id, requester, tokenHash, expiry] = v;
            const j = state.jobs.get(id);
            if (!j || j.requester_user_id !== requester || j.status !== "READY" || j.download_token_hash !== tokenHash ||
                j.download_expires_at <= expiry || j.download_count >= j.max_downloads) return { meta: { changes: 0 } };
            j.download_count += 1;
            return { meta: { changes: 1 } };
          }
          if (normalized.startsWith("UPDATE data_export_jobs SET status='FAILED',error_code='EXPORT_QUEUE_DISPATCH_FAILED'")) {
            const [id] = v;
            const j = state.jobs.get(id);
            if (!j || !["QUEUED", "RETRY_WAIT"].includes(j.status)) return { meta: { changes: 0 } };
            Object.assign(j, { status: "FAILED", error_code: "EXPORT_QUEUE_DISPATCH_FAILED" });
            return { meta: { changes: 1 } };
          }
          if (normalized.startsWith("UPDATE data_export_jobs SET status='FAILED'")) {
            const [id, leaseHash] = v;
            const j = state.jobs.get(id);
            if (!j || !["RUNNING", "FINALIZING"].includes(j.status) || j.lease_token_hash !== leaseHash) return { meta: { changes: 0 } };
            Object.assign(j, { status: "FAILED", artifact_key: null, lease_token_hash: null, lease_expires_at: null, error_code: "EXPORT_JOB_EXPIRED" });
            return { meta: { changes: 1 } };
          }
          if (normalized.startsWith("UPDATE data_export_jobs SET status='CANCELLED'")) {
            const id = v[0];
            const j = state.jobs.get(id);
            if (!j || !["QUEUED", "RETRY_WAIT", "CANCEL_REQUESTED"].includes(j.status)) return { meta: { changes: 0 } };
            j.status = "CANCELLED";
            return { meta: { changes: 1 } };
          }
          if (normalized.startsWith("UPDATE data_export_jobs SET status='CANCEL_REQUESTED'")) {
            const id = v[0];
            const j = state.jobs.get(id);
            if (!j || !["RUNNING", "FINALIZING"].includes(j.status)) return { meta: { changes: 0 } };
            j.status = "CANCEL_REQUESTED";
            return { meta: { changes: 1 } };
          }
          throw new Error("UNIMPLEMENTED_FAKE_D1_RUN: " + normalized);
        },
        async all() { return { results: [] }; }
      };
      return statement;
    },
    async batch(statements) {
      const jobsBefore = new Map([...state.jobs].map(([key, value]) => [key, structuredClone(value)]));
      const outboxBefore = new Map([...state.outbox].map(([key, value]) => [key, structuredClone(value)]));
      const auditBefore = structuredClone(state.audit);
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        return results;
      } catch (error) {
        state.jobs = jobsBefore;
        state.outbox = outboxBefore;
        state.audit = auditBefore;
        throw error;
      }
    }
  };
  const env = {
    DB,
    EXPORT_JOBS_ENABLED: "true",
    EXPORT_ENCRYPTION_KEY: "test-only-export-key-material-32-bytes-minimum",
    EXPORT_ENCRYPTION_KEY_VERSION: "test-kek-v1",
    EXPORT_QUEUE: {
      async send(message) {
        if (state.queueFails) throw new Error("queue down");
        state.sent.push(message);
      }
    },
    EXPORT_BUCKET: {
      async put(key, bytes) { state.objects.set(key, new Uint8Array(bytes)); },
      async get(key) {
        state.reads += 1;
        const bytes = state.objects.get(key);
        return bytes ? { async arrayBuffer() {
          const copy = bytes.slice();
          if (state.corruptReadback && copy.length) copy[0] ^= 0xff;
          return copy.buffer;
        } } : null;
      },
      async delete(key) { state.objects.delete(key); }
    }
  };
  return { env, state };
}


test("versioned export catalogue is immutable and denies unreviewed scopes, formats and categories", () => {
  assert.equal(EXPORT_CATALOGUE_VERSION, 1);
  assert.equal(EXPORT_CATALOGUE.version, 1);
  assert.deepEqual(resolveExportPlan({ scope: "PERSONAL", format: "JSON", categories: ["profile"] }).value.categories, ["profile"]);
  assert.equal(resolveExportPlan({ scope: "ORGANIZATION", format: "JSON", categories: ["profile"] }).error, "EXPORT_SCOPE_NOT_SUPPORTED");
  assert.equal(resolveExportPlan({ scope: "PERSONAL", format: "ZIP", categories: ["profile"] }).error, "EXPORT_FORMAT_NOT_SUPPORTED");
  assert.equal(resolveExportPlan({ scope: "PERSONAL", format: "JSON", categories: ["missions"] }).error, "EXPORT_CATEGORY_NOT_SUPPORTED");
  assert.equal(Object.isFrozen(EXPORT_CATALOGUE.scopes.PERSONAL.categories.profile.fields), true);
});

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
  assert.equal(encryptionSecretFor({
    EXPORT_ENCRYPTION_KEYS_JSON: JSON.stringify({ v1: oldKey }),
    EXPORT_ENCRYPTION_KEY_VERSION: "v2",
    EXPORT_ENCRYPTION_KEY: currentKey
  }, "v2"), currentKey);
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

test("runtime rejects weak encryption configuration before accepting a job", async () => {
  const { env } = runtimeFixture();
  env.EXPORT_ENCRYPTION_KEY = "too-short";
  const response = await handleDataExportJobsRequest(new Request("https://worker.example/api/data-exports/jobs", {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": "idempotency-key-0006" },
    body: JSON.stringify({ format: "JSON", categories: ["profile"] })
  }), env, { user: { id: "user-a" } });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "EXPORT_STORAGE_NOT_CONFIGURED");
});

test("expired queued export is failed and acknowledged without reading profile or writing R2", async () => {
  const { env, state } = runtimeFixture();
  state.jobs.set("job-expired", {
    id: "job-expired", requester_user_id: "user-a", tenant_id: null, scope_type: "PERSONAL",
    subject_user_id: "user-a", schema_version: 1, format: "JSON", categories_json: '["profile"]', status: "QUEUED",
    rows_processed: 0, bytes_processed: 0, attempt_count: 0, artifact_key: null,
    created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z",
    expires_at: "2026-01-02T00:00:00Z", purge_after: "2026-02-01T00:00:00Z",
    lease_token_hash: null, lease_expires_at: null
  });
  let acked = false;
  const result = await processDataExportQueueMessage({
    body: { type: "EXPORT_JOB", job_id: "job-expired" },
    ack() { acked = true; },
    retry() { throw new Error("expired job must not be retried"); }
  }, env);
  assert.equal(result.error, "EXPORT_JOB_EXPIRED");
  assert.equal(acked, true);
  assert.equal(state.jobs.get("job-expired").status, "FAILED");
  assert.equal(state.objects.size, 0);
});

test("queue worker refuses jobs created under an unknown catalogue version", async () => {
  const { env, state } = runtimeFixture();
  state.jobs.set("job-stale-catalogue", {
    id: "job-stale-catalogue", requester_user_id: "user-a", tenant_id: null, scope_type: "PERSONAL",
    subject_user_id: "user-a", schema_version: 999, format: "JSON", categories_json: '["profile"]', status: "QUEUED",
    rows_processed: 0, bytes_processed: 0, attempt_count: 0, artifact_key: null,
    expires_at: "2026-12-25T00:00:00Z", purge_after: "2027-01-25T00:00:00Z",
    lease_token_hash: null, lease_expires_at: null
  });
  let retried = false;
  const result = await processDataExportQueueMessage({
    body: { type: "EXPORT_JOB", job_id: "job-stale-catalogue" },
    ack() { throw new Error("unknown catalogue version must not be acknowledged as complete"); },
    retry() { retried = true; }
  }, env);
  assert.equal(result.ok, false);
  assert.equal(retried, true);
  assert.equal(state.jobs.get("job-stale-catalogue").status, "RETRY_WAIT");
  assert.equal(state.objects.size, 0);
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

test("personal export create → Queue worker → encrypted R2 → one-use download is connected", async () => {
  const { env, state } = runtimeFixture();
  state.users.set("user-a", {
    id: "user-a", role: "CLIENT", email: "a@example.invalid", first_name: "Test", last_name: "A",
    phone: "000", status: "active", created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-02T00:00:00Z",
    password_hash: "never-export"
  });
  const create = await handleDataExportJobsRequest(new Request("https://worker.example/api/data-exports/jobs", {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": "idempotency-key-0001" },
    body: JSON.stringify({ format: "JSON", categories: ["profile"] })
  }), env, { user: { id: "user-a" } });
  assert.equal(create.status, 202);
  const created = await create.json();
  assert.equal(created.job.status, "QUEUED");
  assert.equal(typeof created.download_token, "string");
  assert.equal(state.sent.length, 1);
  assert.equal([...state.outbox.values()][0].status, "PUBLISHED");

  const messageState = { acked: false, retried: false };
  const processed = await processDataExportQueueMessage({
    body: state.sent[0],
    ack() { messageState.acked = true; },
    retry() { messageState.retried = true; }
  }, env);
  assert.equal(processed.ok, true);
  assert.equal(messageState.acked, true);
  assert.equal(messageState.retried, false);
  const job = state.jobs.get(created.job.id);
  assert.equal(job.status, "READY");
  assert.equal(state.objects.has(job.artifact_key), true);

  const status = await handleDataExportJobsRequest(new Request("https://worker.example/api/data-exports/jobs/" + job.id), env, { user: { id: "user-a" } });
  assert.equal(status.status, 200);
  assert.equal((await status.json()).job.status, "READY");

  const rotated = await handleDataExportJobsRequest(new Request("https://worker.example/api/data-exports/jobs/" + job.id + "/token", { method: "POST" }), env, { user: { id: "user-a" } });
  assert.equal(rotated.status, 200);
  const rotatedToken = (await rotated.json()).download_token;
  const downloadRequest = token => new Request("https://worker.example/api/data-exports/jobs/" + job.id + "/download", {
    headers: { "x-export-download-token": token }
  });
  const readsBeforeInvalid = state.reads;
  const invalid = await handleDataExportJobsRequest(downloadRequest("not-the-download-token"), env, { user: { id: "user-a" } });
  assert.equal(invalid.status, 403);
  assert.equal(state.reads, readsBeforeInvalid, "invalid token must be rejected before R2 access");
  const downloaded = await handleDataExportJobsRequest(downloadRequest(rotatedToken), env, { user: { id: "user-a" } });
  assert.equal(downloaded.status, 200);
  const payload = JSON.parse(await downloaded.text());
  assert.equal(payload.categories.profile.email, "a@example.invalid");
  assert.equal(Object.hasOwn(payload.categories.profile, "password_hash"), false);
  const downloadAudit = state.audit.find(event => event.event_type === "DOWNLOAD_AUTHORIZED" && event.job_id === job.id);
  assert.ok(downloadAudit);
  assert.equal(JSON.parse(downloadAudit.metadata_json).bytes, JSON.parse(job.manifest_json).plaintext_bytes);
  const replay = await handleDataExportJobsRequest(downloadRequest(rotatedToken), env, { user: { id: "user-a" } });
  assert.equal(replay.status, 403);

  const secondCreate = await handleDataExportJobsRequest(new Request("https://worker.example/api/data-exports/jobs", {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": "idempotency-key-0007" },
    body: JSON.stringify({ format: "JSON", categories: ["profile"] })
  }), env, { user: { id: "user-a" } });
  const secondJob = (await secondCreate.json()).job;
  await processDataExportQueueMessage({
    body: state.sent[1],
    ack() {},
    retry() { throw new Error("unexpected retry for second export"); }
  }, env);
  const secondTokenResponse = await handleDataExportJobsRequest(new Request("https://worker.example/api/data-exports/jobs/" + secondJob.id + "/token", { method: "POST" }), env, { user: { id: "user-a" } });
  const secondToken = (await secondTokenResponse.json()).download_token;
  state.auditFails = true;
  const auditFailure = await handleDataExportJobsRequest(
    new Request("https://worker.example/api/data-exports/jobs/" + secondJob.id + "/download", {
      headers: { "x-export-download-token": secondToken }
    }), env, { user: { id: "user-a" } });
  assert.equal(auditFailure.status, 503);
  assert.equal(state.jobs.get(secondJob.id).download_count, 0, "audit failure must roll back one-use token consumption");
});

test("concurrent one-use downloads allow at most one response", async () => {
  const { env, state } = runtimeFixture();
  state.users.set("user-a", {
    id: "user-a", role: "CLIENT", email: "a@example.invalid", first_name: "Test", last_name: "A",
    phone: "000", status: "active", created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-02T00:00:00Z"
  });
  const create = await handleDataExportJobsRequest(new Request("https://worker.example/api/data-exports/jobs", {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": "idempotency-key-0008" },
    body: JSON.stringify({ format: "JSON", categories: ["profile"] })
  }), env, { user: { id: "user-a" } });
  const created = await create.json();
  await processDataExportQueueMessage({
    body: state.sent[0],
    ack() {},
    retry() { throw new Error("unexpected retry"); }
  }, env);
  const tokenResult = await handleDataExportJobsRequest(
    new Request("https://worker.example/api/data-exports/jobs/" + created.job.id + "/token", { method: "POST" }),
    env, { user: { id: "user-a" } }
  );
  const token = (await tokenResult.json()).download_token;
  const makeRequest = () => new Request("https://worker.example/api/data-exports/jobs/" + created.job.id + "/download", {
    headers: { "x-export-download-token": token }
  });
  const responses = await Promise.all([
    handleDataExportJobsRequest(makeRequest(), env, { user: { id: "user-a" } }),
    handleDataExportJobsRequest(makeRequest(), env, { user: { id: "user-a" } })
  ]);
  assert.equal(responses.filter(response => response.status === 200).length, 1);
  assert.equal(responses.filter(response => response.status === 403).length, 1);
  assert.equal(state.jobs.get(created.job.id).download_count, 1);
});

test("expired FINALIZING lease recovers and removes the previous orphan candidate", async () => {
  const { env, state } = runtimeFixture();
  state.users.set("user-a", {
    id: "user-a", role: "CLIENT", email: "a@example.invalid", first_name: "Test", last_name: "A",
    phone: "000", status: "active", created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-02T00:00:00Z"
  });
  const oldKey = "personal-exports/job-recovery/old-attempt.enc";
  state.objects.set(oldKey, new Uint8Array([1, 2, 3]));
  state.jobs.set("job-recovery", {
    id: "job-recovery", requester_user_id: "user-a", tenant_id: null, scope_type: "PERSONAL",
    subject_user_id: "user-a", schema_version: 1, format: "JSON", categories_json: '["profile"]', status: "FINALIZING",
    rows_processed: 0, bytes_processed: 0, attempt_count: 1, artifact_key: oldKey,
    created_at: "2026-12-24T00:00:00Z", updated_at: "2026-12-24T00:00:00Z",
    expires_at: "2026-12-25T00:00:00Z", purge_after: "2027-01-25T00:00:00Z",
    lease_token_hash: "old-lease-hash", lease_expires_at: "2020-01-01T00:00:00Z",
    download_token_hash: "download-token-hash", download_count: 0, max_downloads: 1
  });
  let acked = false;
  const result = await processDataExportQueueMessage({
    body: { type: "EXPORT_JOB", job_id: "job-recovery" },
    ack() { acked = true; },
    retry() { throw new Error("unexpected retry"); }
  }, env);
  assert.equal(result.ok, true);
  assert.equal(acked, true);
  const job = state.jobs.get("job-recovery");
  assert.equal(job.status, "READY");
  assert.notEqual(job.artifact_key, oldKey);
  assert.equal(state.objects.has(oldKey), false);
  assert.equal(state.objects.has(job.artifact_key), true);
});

test("idempotency insert race replays the winning job and dispatches its pending outbox", async () => {
  const { env, state } = runtimeFixture({ insertRace: true });
  const response = await handleDataExportJobsRequest(new Request("https://worker.example/api/data-exports/jobs", {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": "idempotency-key-race-01" },
    body: JSON.stringify({ format: "JSON", categories: ["profile"] })
  }), env, { user: { id: "user-a" } });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).idempotent_replay, true);
  assert.equal(state.sent.length, 1);
  assert.equal([...state.outbox.values()][0].status, "PUBLISHED");
});

test("Queue retry cannot claim a RETRY_WAIT job before next_attempt_at", async () => {
  const { env, state } = runtimeFixture();
  const nextAttempt = new Date(Date.now() + 60_000).toISOString();
  state.jobs.set("job-backoff", {
    id: "job-backoff", requester_user_id: "user-a", tenant_id: null, scope_type: "PERSONAL",
    subject_user_id: "user-a", status: "RETRY_WAIT", attempt_count: 1, next_attempt_at: nextAttempt,
    lease_expires_at: null, artifact_key: null
  });
  let retried = false;
  const result = await processDataExportQueueMessage({
    body: { type: "EXPORT_JOB", job_id: "job-backoff" },
    ack() { throw new Error("future retry must not be acknowledged"); },
    retry() { retried = true; }
  }, env);
  assert.equal(result.ok, false);
  assert.equal(retried, true);
  assert.equal(state.jobs.get("job-backoff").status, "RETRY_WAIT");
  assert.equal(state.jobs.get("job-backoff").attempt_count, 1);
});

test("Queue dispatch failure leaves a recoverable outbox and idempotent retry", async () => {
  const { env, state } = runtimeFixture({ queueFails: true });
  const request = () => new Request("https://worker.example/api/data-exports/jobs", {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": "idempotency-key-0002" },
    body: JSON.stringify({ format: "JSON", categories: ["profile"] })
  });
  const first = await handleDataExportJobsRequest(request(), env, { user: { id: "user-a" } });
  assert.equal(first.status, 202);
  const firstBody = await first.json();
  assert.equal(firstBody.dispatch_pending, true);
  assert.equal(typeof firstBody.download_token, "string");
  const job = state.jobs.get(firstBody.job.id);
  assert.equal(job.idempotency_key.length, 64);
  assert.notEqual(job.idempotency_key, "idempotency-key-0002");
  assert.equal([...state.outbox.values()][0].status, "PENDING");

  state.queueFails = false;
  const retry = await handleDataExportJobsRequest(request(), env, { user: { id: "user-a" } });
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).idempotent_replay, true);
  assert.equal(state.sent.length, 1);
  assert.equal([...state.outbox.values()][0].status, "PUBLISHED");
});

test("outbox dispatch stops after ten failures instead of retrying forever", async () => {
  const { env, state } = runtimeFixture({ queueFails: true });
  const request = () => new Request("https://worker.example/api/data-exports/jobs", {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": "idempotency-key-0004" },
    body: JSON.stringify({ format: "JSON", categories: ["profile"] })
  });
  const first = await handleDataExportJobsRequest(request(), env, { user: { id: "user-a" } });
  assert.equal(first.status, 202);
  const outbox = [...state.outbox.values()][0];
  outbox.attempt_count = 9;
  const second = await handleDataExportJobsRequest(request(), env, { user: { id: "user-a" } });
  assert.equal(second.status, 202);
  assert.equal((await second.json()).dispatch_pending, true);
  assert.equal(outbox.status, "FAILED");
  assert.equal(outbox.attempt_count, 10);
  const failedJob = [...state.jobs.values()][0];
  assert.equal(failedJob.status, "FAILED");
  assert.equal(failedJob.error_code, "EXPORT_QUEUE_DISPATCH_FAILED");
  const third = await handleDataExportJobsRequest(request(), env, { user: { id: "user-a" } });
  assert.equal(third.status, 200);
  const terminal = await third.json();
  assert.equal(terminal.job.status, "FAILED");
  assert.equal(terminal.job.error_code, "EXPORT_QUEUE_DISPATCH_FAILED");
  assert.equal(outbox.attempt_count, 10);
  assert.equal(state.sent.length, 0);
});

test("R2 post-upload read-back mismatch prevents READY and removes the candidate", async () => {
  const { env, state } = runtimeFixture();
  state.users.set("user-a", {
    id: "user-a", role: "CLIENT", email: "a@example.invalid", first_name: "Test", last_name: "A",
    phone: "000", status: "active", created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-02T00:00:00Z"
  });
  const create = await handleDataExportJobsRequest(new Request("https://worker.example/api/data-exports/jobs", {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": "idempotency-key-0005" },
    body: JSON.stringify({ format: "JSON", categories: ["profile"] })
  }), env, { user: { id: "user-a" } });
  assert.equal(create.status, 202);
  const created = await create.json();
  state.corruptReadback = true;
  let retried = false;
  const result = await processDataExportQueueMessage({
    body: state.sent[0],
    ack() { throw new Error("corrupt artifact must not be acknowledged as complete"); },
    retry() { retried = true; }
  }, env);
  assert.equal(result.ok, false);
  assert.equal(retried, true);
  const job = state.jobs.get(created.job.id);
  assert.equal(job.status, "RETRY_WAIT");
  assert.equal(job.artifact_key, null);
  assert.equal(state.objects.size, 0);
});

test("personal export cannot be read or downloaded by another account", async () => {
  const { env, state } = runtimeFixture();
  state.jobs.set("job-private", {
    id: "job-private", requester_user_id: "user-a", tenant_id: null, scope_type: "PERSONAL",
    subject_user_id: "user-a", categories_json: '["profile"]', status: "QUEUED",
    rows_processed: 0, bytes_processed: 0, attempt_count: 0, created_at: "2026-12-24T00:00:00Z",
    updated_at: "2026-12-24T00:00:00Z", expires_at: "2026-12-25T00:00:00Z", download_expires_at: null
  });
  const response = await handleDataExportJobsRequest(
    new Request("https://worker.example/api/data-exports/jobs/job-private"),
    env,
    { user: { id: "user-b" } }
  );
  assert.equal(response.status, 404);
});

test("read and cancel paths remain available when the Queue producer is temporarily absent", async () => {
  const { env, state } = runtimeFixture();
  delete env.EXPORT_QUEUE;
  state.jobs.set("job-readable", {
    id: "job-readable", requester_user_id: "user-a", tenant_id: null, scope_type: "PERSONAL",
    subject_user_id: "user-a", categories_json: '["profile"]', status: "QUEUED",
    rows_processed: 0, bytes_processed: 0, attempt_count: 0, created_at: "2026-12-24T00:00:00Z",
    updated_at: "2026-12-24T00:00:00Z", expires_at: "2026-12-25T00:00:00Z", download_expires_at: null
  });
  const status = await handleDataExportJobsRequest(
    new Request("https://worker.example/api/data-exports/jobs/job-readable"), env, { user: { id: "user-a" } }
  );
  assert.equal(status.status, 200);
  const cancel = await handleDataExportJobsRequest(
    new Request("https://worker.example/api/data-exports/jobs/job-readable/cancel", { method: "POST" }), env, { user: { id: "user-a" } }
  );
  assert.equal(cancel.status, 200);
  assert.equal((await cancel.json()).job.status, "CANCELLED");
  const create = await handleDataExportJobsRequest(new Request("https://worker.example/api/data-exports/jobs", {
    method: "POST", headers: { "content-type": "application/json", "idempotency-key": "idempotency-key-0003" },
    body: JSON.stringify({ format: "JSON", categories: ["profile"] })
  }), env, { user: { id: "user-a" } });
  assert.equal(create.status, 503);
  assert.equal((await create.json()).error, "EXPORT_QUEUE_NOT_CONFIGURED");
});

test("status and cancellation remain available during R2 or encryption-key outages", async () => {
  const { env, state } = runtimeFixture();
  delete env.EXPORT_BUCKET;
  env.EXPORT_ENCRYPTION_KEY = "";
  state.jobs.set("job-storage-outage", {
    id: "job-storage-outage", requester_user_id: "user-a", tenant_id: null, scope_type: "PERSONAL",
    subject_user_id: "user-a", categories_json: '["profile"]', status: "QUEUED",
    rows_processed: 0, bytes_processed: 0, attempt_count: 0, created_at: "2026-12-24T00:00:00Z",
    updated_at: "2026-12-24T00:00:00Z", expires_at: "2026-12-25T00:00:00Z", download_expires_at: null
  });

  const status = await handleDataExportJobsRequest(
    new Request("https://worker.example/api/data-exports/jobs/job-storage-outage"),
    env, { user: { id: "user-a" } }
  );
  assert.equal(status.status, 200);
  assert.equal((await status.json()).job.status, "QUEUED");

  const download = await handleDataExportJobsRequest(
    new Request("https://worker.example/api/data-exports/jobs/job-storage-outage/download", {
      headers: { "x-export-download-token": "any-token" }
    }),
    env, { user: { id: "user-a" } }
  );
  assert.equal(download.status, 503);
  assert.equal((await download.json()).error, "EXPORT_STORAGE_NOT_CONFIGURED");

  const cancel = await handleDataExportJobsRequest(
    new Request("https://worker.example/api/data-exports/jobs/job-storage-outage/cancel", { method: "POST" }),
    env, { user: { id: "user-a" } }
  );
  assert.equal(cancel.status, 200);
  assert.equal((await cancel.json()).job.status, "CANCELLED");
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
