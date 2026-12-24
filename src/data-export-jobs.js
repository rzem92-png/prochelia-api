import { EXPORT_CATALOGUE, EXPORT_CATALOGUE_VERSION, resolveExportPlan } from "./data-export-catalogue.js";
const MAX_ATTEMPTS = 5;
const JOB_TTL_MS = 24 * 60 * 60 * 1000;
const DOWNLOAD_TTL_MS = 15 * 60 * 1000;
const PURGE_GRACE_MS = 30 * 24 * 60 * 60 * 1000;

export async function readBoundedJson(request, maxBytes) {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > maxBytes) return { tooLarge: true };
  if (!request.body) return { body: null };
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    total += part.value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return { tooLarge: true };
    }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return { body: JSON.parse(new TextDecoder().decode(bytes)) }; }
  catch { return { body: null, invalid: true }; }
}

export function encryptionSecretFor(env, keyVersion) {
  if (typeof env?.EXPORT_ENCRYPTION_KEYS_JSON === "string" && env.EXPORT_ENCRYPTION_KEYS_JSON.length) {
    try {
      const ring = JSON.parse(env.EXPORT_ENCRYPTION_KEYS_JSON);
      const key = ring?.[keyVersion];
      if (typeof key === "string" && key.length >= 32) return key;
      if (keyVersion === env?.EXPORT_ENCRYPTION_KEY_VERSION
          && typeof env?.EXPORT_ENCRYPTION_KEY === "string"
          && env.EXPORT_ENCRYPTION_KEY.length >= 32) return env.EXPORT_ENCRYPTION_KEY;
      return null;
    } catch { return null; }
  }
  return keyVersion === env?.EXPORT_ENCRYPTION_KEY_VERSION
    && typeof env?.EXPORT_ENCRYPTION_KEY === "string"
    && env.EXPORT_ENCRYPTION_KEY.length >= 32
    ? env.EXPORT_ENCRYPTION_KEY : null;
}

function reply(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=UTF-8",
      "cache-control": "no-store, private",
      "pragma": "no-cache",
      "x-content-type-options": "nosniff",
      ...headers
    }
  });
}

function b64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromB64url(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

function randomBytes(length = 32) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

function hex(bytes) {
  return [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", value instanceof Uint8Array ? value : new TextEncoder().encode(String(value)));
  return hex(new Uint8Array(digest));
}

function canonicalJson(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + canonicalJson(value[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

export async function normalizeExportRequest(body, idempotencyKey) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "INVALID_EXPORT_REQUEST" };
  const keys = Object.keys(body).sort();
  if (keys.some(key => !["format", "categories"].includes(key))) return { error: "UNKNOWN_EXPORT_FIELD" };
  const format = String(body.format || "JSON").toUpperCase();
  const plan = resolveExportPlan({ scope: "PERSONAL", format, categories: body.categories });
  if (plan.error) return { error: plan.error };
  if (typeof idempotencyKey !== "string" || !/^[A-Za-z0-9._:-]{16,128}$/.test(idempotencyKey)) {
    return { error: "IDEMPOTENCY_KEY_REQUIRED" };
  }
  const normalized = { scope_type: plan.value.scope_type, format: plan.value.format,
    categories: plan.value.categories, schema_version: plan.value.catalogue_version, filters: {} };
  return {
    value: normalized,
    fingerprint: await sha256Hex(canonicalJson(normalized))
  };
}

async function deriveAesKey(secret, usages) {
  if (typeof secret !== "string" || secret.length < 32) throw new Error("EXPORT_ENCRYPTION_KEY_INVALID");
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, usages);
}

export async function encryptExportArtifact(plaintext, secret, keyVersion) {
  if (typeof keyVersion !== "string" || !/^[A-Za-z0-9._-]{1,40}$/.test(keyVersion)) {
    throw new Error("EXPORT_KEY_VERSION_INVALID");
  }
  const payloadKeyBytes = randomBytes(32);
  const payloadKey = await crypto.subtle.importKey("raw", payloadKeyBytes, { name: "AES-GCM" }, false, ["encrypt"]);
  const wrappingKey = await deriveAesKey(secret, ["encrypt"]);
  const payloadIv = randomBytes(12);
  const wrappingIv = randomBytes(12);
  const plaintextBytes = new TextEncoder().encode(plaintext);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: payloadIv }, payloadKey, plaintextBytes));
  const wrappedKey = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: wrappingIv }, wrappingKey, payloadKeyBytes));
  const envelope = {
    version: 1,
    algorithm: "AES-256-GCM",
    key_version: keyVersion,
    payload_iv: b64url(payloadIv),
    wrapped_key_iv: b64url(wrappingIv),
    wrapped_key: b64url(wrappedKey),
    ciphertext: b64url(ciphertext)
  };
  return {
    bytes: new TextEncoder().encode(JSON.stringify(envelope)),
    plaintext_sha256: await sha256Hex(plaintextBytes),
    plaintext_bytes: plaintextBytes.byteLength
  };
}

export async function decryptExportArtifact(encryptedBytes, secret) {
  const envelope = JSON.parse(new TextDecoder().decode(encryptedBytes));
  if (envelope?.version !== 1 || envelope?.algorithm !== "AES-256-GCM") throw new Error("EXPORT_ENVELOPE_INVALID");
  const wrappingKey = await deriveAesKey(secret, ["decrypt"]);
  const payloadKeyBytes = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromB64url(envelope.wrapped_key_iv) },
    wrappingKey,
    fromB64url(envelope.wrapped_key)
  );
  const payloadKey = await crypto.subtle.importKey("raw", payloadKeyBytes, { name: "AES-GCM" }, false, ["decrypt"]);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromB64url(envelope.payload_iv) },
    payloadKey,
    fromB64url(envelope.ciphertext)
  );
  return { plaintext: new TextDecoder().decode(plaintext), key_version: envelope.key_version };
}

export function buildProfileDocument(user, generatedAt = new Date().toISOString()) {
  const profile = {};
  for (const field of EXPORT_CATALOGUE.scopes.PERSONAL.categories.profile.fields) profile[field] = user?.[field] ?? null;
  return JSON.stringify({
    schema: "belybuz.personal-export",
    schema_version: EXPORT_CATALOGUE_VERSION,
    catalogue_version: EXPORT_CATALOGUE_VERSION,
    generated_at: generatedAt,
    scope: "PERSONAL",
    categories: { profile },
    exclusions: ["password_hash", "session_tokens", "authentication_secrets", "third_party_records", "private_evidence"]
  });
}

function parseJobPath(pathname) {
  const match = pathname.match(/^\/api\/data-exports\/jobs\/([A-Za-z0-9_-]{1,80})(?:\/(cancel|download|token))?$/);
  return match ? { id: match[1], action: match[2] || "status" } : null;
}

function databaseReady(env) {
  return env?.EXPORT_JOBS_ENABLED === "true" && Boolean(env.DB);
}

function storageReady(env) {
  return databaseReady(env)
    && Boolean(env.EXPORT_BUCKET?.put && env.EXPORT_BUCKET?.get && env.EXPORT_BUCKET?.delete)
    && typeof env.EXPORT_ENCRYPTION_KEY === "string"
    && env.EXPORT_ENCRYPTION_KEY.length >= 32
    && typeof env.EXPORT_ENCRYPTION_KEY_VERSION === "string"
    && /^[A-Za-z0-9._-]{1,40}$/.test(env.EXPORT_ENCRYPTION_KEY_VERSION);
}

function safeJob(job) {
  if (!job) return null;
  return {
    id: job.id,
    scope_type: job.scope_type,
    format: job.format,
    categories: JSON.parse(job.categories_json || "[]"),
    status: job.status,
    rows_processed: Number(job.rows_processed || 0),
    bytes_processed: Number(job.bytes_processed || 0),
    attempt_count: Number(job.attempt_count || 0),
    created_at: job.created_at,
    updated_at: job.updated_at,
    completed_at: job.completed_at || null,
    expires_at: job.expires_at,
    download_expires_at: job.download_expires_at || null,
    error_code: job.error_code || null
  };
}

async function getOwnedJob(env, jobId, userId) {
  return env.DB.prepare(
    "SELECT * FROM data_export_jobs WHERE id=? AND requester_user_id=? AND scope_type='PERSONAL' LIMIT 1"
  ).bind(jobId, userId).first();
}

async function dispatchOutbox(env, jobId) {
  const now = new Date().toISOString();
  const outbox = await env.DB.prepare(
    "SELECT id FROM data_export_outbox WHERE job_id=? AND event_type='EXPORT_REQUESTED' AND attempt_count<10 AND (status='PENDING' OR (status='LEASED' AND lease_expires_at<?)) LIMIT 1"
  ).bind(jobId, now).first();
  if (!outbox?.id) {
    const current = await env.DB.prepare(
      "SELECT status FROM data_export_outbox WHERE job_id=? AND event_type='EXPORT_REQUESTED' LIMIT 1"
    ).bind(jobId).first();
    if (current?.status === "FAILED") {
      await env.DB.prepare(
        "UPDATE data_export_jobs SET status='FAILED',error_code='EXPORT_QUEUE_DISPATCH_FAILED',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('QUEUED','RETRY_WAIT')"
      ).bind(jobId).run();
      throw new Error("EXPORT_DISPATCH_ATTEMPTS_EXHAUSTED");
    }
    return;
  }
  const lease = b64url(randomBytes(32));
  const leaseHash = await sha256Hex(lease);
  const leaseUntil = new Date(Date.now() + 60_000).toISOString();
  const claimed = await env.DB.prepare(
    "UPDATE data_export_outbox SET status='LEASED',lease_token_hash=?,lease_expires_at=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND (status='PENDING' OR (status='LEASED' AND lease_expires_at<?))"
  ).bind(leaseHash, leaseUntil, outbox.id, now).run();
  if (Number(claimed?.meta?.changes || 0) !== 1) return;
  try {
    await env.EXPORT_QUEUE.send({ type: "EXPORT_JOB", job_id: jobId });
    await env.DB.prepare(
      "UPDATE data_export_outbox SET status='PUBLISHED',published_at=CURRENT_TIMESTAMP,lease_token_hash=NULL,lease_expires_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='LEASED' AND lease_token_hash=?"
    ).bind(outbox.id, leaseHash).run();
  } catch (_) {
    await env.DB.prepare(
      "UPDATE data_export_outbox SET status=CASE WHEN attempt_count+1>=10 THEN 'FAILED' ELSE 'PENDING' END,attempt_count=MIN(attempt_count+1,10),lease_token_hash=NULL,lease_expires_at=NULL,last_error_code='QUEUE_SEND_FAILED',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='LEASED' AND lease_token_hash=?"
    ).bind(outbox.id, leaseHash).run();
    const latestOutbox = await env.DB.prepare(
      "SELECT status FROM data_export_outbox WHERE id=?"
    ).bind(outbox.id).first();
    if (latestOutbox?.status === "FAILED") {
      await env.DB.prepare(
        "UPDATE data_export_jobs SET status='FAILED',error_code='EXPORT_QUEUE_DISPATCH_FAILED',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('QUEUED','RETRY_WAIT')"
      ).bind(jobId).run();
    }
    throw new Error("EXPORT_QUEUE_UNAVAILABLE");
  }
}

export async function handleDataExportJobsRequest(request, env, auth) {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const parsed = parseJobPath(url.pathname);
  const isCreate = url.pathname === "/api/data-exports/jobs" && method === "POST";
  if (!isCreate && !parsed) return null;
  if (!auth?.user?.id) return reply({ ok: false, error: "UNAUTHENTICATED" }, 401);
  if (!databaseReady(env)) return reply({ ok: false, error: "EXPORT_RUNTIME_NOT_CONFIGURED", read_enabled: false, write_enabled: false }, 503);
  if ((isCreate || parsed?.action === "download") && !storageReady(env)) {
    return reply({ ok: false, error: "EXPORT_STORAGE_NOT_CONFIGURED", read_enabled: true, write_enabled: false }, 503);
  }
  if (isCreate && !env.EXPORT_QUEUE?.send) return reply({ ok: false, error: "EXPORT_QUEUE_NOT_CONFIGURED", read_enabled: true, write_enabled: false }, 503);
  const userId = String(auth.user.id);

  if (isCreate) {
    if (!String(request.headers.get("content-type") || "").toLowerCase().startsWith("application/json")) {
      return reply({ ok: false, error: "CONTENT_TYPE_MUST_BE_JSON" }, 415);
    }
    const parsedBody = await readBoundedJson(request, 4096);
    if (parsedBody.tooLarge) return reply({ ok: false, error: "EXPORT_REQUEST_TOO_LARGE" }, 413);
    if (parsedBody.invalid) return reply({ ok: false, error: "INVALID_EXPORT_REQUEST" }, 400);
    const body = parsedBody.body;
    const idempotencyKey = request.headers.get("idempotency-key") || "";
    const normalized = await normalizeExportRequest(body, idempotencyKey);
    if (normalized.error) return reply({ ok: false, error: normalized.error }, 400);
    const idempotencyHash = await sha256Hex(idempotencyKey);
    const existing = await env.DB.prepare(
      "SELECT * FROM data_export_jobs WHERE requester_user_id=? AND scope_type='PERSONAL' AND tenant_id IS NULL AND idempotency_key=? LIMIT 1"
    ).bind(userId, idempotencyHash).first();
    if (existing) {
      if (existing.request_fingerprint !== normalized.fingerprint) return reply({ ok: false, error: "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_REQUEST" }, 409);
      if (["QUEUED", "RETRY_WAIT"].includes(existing.status)) {
        try { await dispatchOutbox(env, existing.id); } catch (_) {
          return reply({ ok: true, idempotent_replay: true, dispatch_pending: true, job: safeJob(existing) }, 202);
        }
      }
      return reply({ ok: true, idempotent_replay: true, job: safeJob(existing) }, 200);
    }

    const now = Date.now();
    const id = crypto.randomUUID();
    const downloadToken = b64url(randomBytes(32));
    const tokenHash = await sha256Hex(downloadToken);
    const expiresAt = new Date(now + JOB_TTL_MS).toISOString();
    const purgeAfter = new Date(now + JOB_TTL_MS + PURGE_GRACE_MS).toISOString();
    try {
      await env.DB.prepare(
        "INSERT INTO data_export_jobs (id,requester_user_id,scope_type,subject_user_id,idempotency_key,request_fingerprint,schema_version,format,categories_json,filters_json,download_token_hash,max_downloads,expires_at,purge_after) VALUES (?,?,'PERSONAL',?,?,?,?, 'JSON',?,'{}',?,1,?,?)"
      ).bind(id, userId, userId, idempotencyHash, normalized.fingerprint, 1, JSON.stringify(normalized.value.categories), tokenHash, expiresAt, purgeAfter).run();
    } catch (error) {
      const raced = await env.DB.prepare(
        "SELECT * FROM data_export_jobs WHERE requester_user_id=? AND scope_type='PERSONAL' AND tenant_id IS NULL AND idempotency_key=? LIMIT 1"
      ).bind(userId, idempotencyHash).first();
      if (!raced) return reply({ ok: false, error: "EXPORT_JOB_CREATE_FAILED" }, 503);
      if (raced.request_fingerprint !== normalized.fingerprint) return reply({ ok: false, error: "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_REQUEST" }, 409);
      if (["QUEUED", "RETRY_WAIT"].includes(raced.status)) {
        try { await dispatchOutbox(env, raced.id); } catch (_) {
          return reply({ ok: true, idempotent_replay: true, dispatch_pending: true, job: safeJob(raced) }, 202);
        }
      }
      return reply({ ok: true, idempotent_replay: true, job: safeJob(raced) }, 200);
    }
    let dispatchPending = false;
    try { await dispatchOutbox(env, id); } catch (_) { dispatchPending = true; }
    return reply({ ok: true, idempotent_replay: false, dispatch_pending: dispatchPending,
      job: { id, scope_type: "PERSONAL", format: "JSON", categories: ["profile"], status: "QUEUED", expires_at: expiresAt },
      download_token: downloadToken }, 202);
  }

  if (method === "GET" && parsed.action === "status") {
    const job = await getOwnedJob(env, parsed.id, userId);
    if (!job) return reply({ ok: false, error: "EXPORT_JOB_NOT_FOUND" }, 404);
    return reply({ ok: true, job: safeJob(job) });
  }

  if (method === "POST" && parsed.action === "token") {
    const job = await getOwnedJob(env, parsed.id, userId);
    if (!job || ["CANCEL_REQUESTED", "CANCELLED", "FAILED", "EXPIRED"].includes(job.status)) return reply({ ok: false, error: "EXPORT_JOB_NOT_AVAILABLE" }, 404);
    if (job.expires_at <= new Date().toISOString()) return reply({ ok: false, error: "EXPORT_JOB_EXPIRED" }, 410);
    if (job.status === "READY" && !storageReady(env)) {
      return reply({ ok: false, error: "EXPORT_STORAGE_NOT_CONFIGURED", read_enabled: true, write_enabled: false }, 503);
    }
    if (["QUEUED", "RETRY_WAIT"].includes(job.status) && !env.EXPORT_QUEUE?.send) {
      return reply({ ok: false, error: "EXPORT_QUEUE_NOT_CONFIGURED", read_enabled: true, write_enabled: false }, 503);
    }
    const downloadToken = b64url(randomBytes(32));
    const tokenHash = await sha256Hex(downloadToken);
    const expiry = job.status === "READY"
      ? new Date(Math.min(Date.now() + DOWNLOAD_TTL_MS, Date.parse(job.expires_at))).toISOString()
      : null;
    const rotated = await env.DB.prepare(
      "UPDATE data_export_jobs SET download_token_hash=?,download_expires_at=?,download_count=0,updated_at=CURRENT_TIMESTAMP WHERE id=? AND requester_user_id=? AND status IN ('QUEUED','RUNNING','RETRY_WAIT','FINALIZING','READY')"
    ).bind(tokenHash, expiry, parsed.id, userId).run();
    if (Number(rotated?.meta?.changes || 0) !== 1) return reply({ ok: false, error: "EXPORT_JOB_STATE_CHANGED" }, 409);
    if (["QUEUED", "RETRY_WAIT"].includes(job.status)) {
      try { await dispatchOutbox(env, parsed.id); } catch (_) {}
    }
    return reply({ ok: true, download_token: downloadToken, job: safeJob(await getOwnedJob(env, parsed.id, userId)) }, 200);
  }

  if (method === "POST" && parsed.action === "cancel") {
    const job = await getOwnedJob(env, parsed.id, userId);
    if (!job) return reply({ ok: false, error: "EXPORT_JOB_NOT_FOUND" }, 404);
    if (["QUEUED", "RETRY_WAIT"].includes(job.status)) {
      await env.DB.prepare(
        "UPDATE data_export_jobs SET status='CANCELLED',cancel_requested_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND requester_user_id=? AND status IN ('QUEUED','RETRY_WAIT')"
      ).bind(parsed.id, userId).run();
    } else if (["RUNNING", "FINALIZING"].includes(job.status)) {
      await env.DB.prepare(
        "UPDATE data_export_jobs SET status='CANCEL_REQUESTED',cancel_requested_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND requester_user_id=? AND status IN ('RUNNING','FINALIZING')"
      ).bind(parsed.id, userId).run();
    }
    const updated = await getOwnedJob(env, parsed.id, userId);
    return reply({ ok: true, job: safeJob(updated) });
  }

  if (method === "GET" && parsed.action === "download") {
    const token = request.headers.get("x-export-download-token") || "";
    if (!token || token.length > 128) return reply({ ok: false, error: "DOWNLOAD_TOKEN_REQUIRED" }, 401);
    const tokenHash = await sha256Hex(token);
    const job = await getOwnedJob(env, parsed.id, userId);
    if (!job || job.status !== "READY" || !job.download_expires_at || job.download_expires_at <= new Date().toISOString()) {
      return reply({ ok: false, error: "EXPORT_NOT_AVAILABLE" }, 404);
    }
    if (job.download_token_hash !== tokenHash || Number(job.download_count || 0) >= Number(job.max_downloads || 1)) {
      return reply({ ok: false, error: "DOWNLOAD_TOKEN_INVALID_OR_USED" }, 403);
    }
    const object = await env.EXPORT_BUCKET.get(job.artifact_key);
    if (!object) return reply({ ok: false, error: "EXPORT_ARTIFACT_MISSING" }, 503);
    const encryptedBytes = new Uint8Array(await object.arrayBuffer());
    if (await sha256Hex(encryptedBytes) !== job.artifact_sha256) return reply({ ok: false, error: "EXPORT_ARTIFACT_INTEGRITY_FAILED" }, 503);
    const decryptionSecret = encryptionSecretFor(env, job.encryption_key_version);
    if (!decryptionSecret) return reply({ ok: false, error: "EXPORT_KEY_VERSION_UNAVAILABLE" }, 503);
    const decrypted = await decryptExportArtifact(encryptedBytes, decryptionSecret);
    const manifest = JSON.parse(job.manifest_json || "{}");
    if (decrypted.key_version !== job.encryption_key_version || await sha256Hex(decrypted.plaintext) !== manifest.plaintext_sha256) {
      return reply({ ok: false, error: "EXPORT_PLAINTEXT_INTEGRITY_FAILED" }, 503);
    }
    let consumed;
    try {
      const audit = env.DB.prepare(
        "INSERT INTO data_export_audit_events(id,job_id,actor_type,event_type,metadata_json) VALUES(?,?,'HUMAN','DOWNLOAD_AUTHORIZED',?)"
      ).bind(crypto.randomUUID(), parsed.id, JSON.stringify({ format: job.format, bytes: Number(manifest.plaintext_bytes || 0) }));
      const consume = env.DB.prepare(
        "UPDATE data_export_jobs SET download_count=download_count+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND requester_user_id=? AND status='READY' AND download_token_hash=? AND download_expires_at>? AND download_count<max_downloads"
      ).bind(parsed.id, userId, tokenHash, new Date().toISOString());
      const results = await env.DB.batch([audit, consume]);
      consumed = results?.[1];
    } catch (_) {
      return reply({ ok: false, error: "EXPORT_AUDIT_UNAVAILABLE" }, 503);
    }
    if (Number(consumed?.meta?.changes || 0) !== 1) return reply({ ok: false, error: "DOWNLOAD_TOKEN_INVALID_OR_USED" }, 403);
    return new Response(decrypted.plaintext, {
      status: 200,
      headers: {
        "content-type": "application/json; charset=UTF-8",
        "content-disposition": 'attachment; filename="belybuz-personal-export.json"',
        "cache-control": "no-store, private",
        "pragma": "no-cache",
        "x-content-type-options": "nosniff"
      }
    });
  }
  const allow = ["cancel", "token"].includes(parsed.action) ? "POST" : "GET";
  return reply({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405, { allow });
}

export async function purgeExpiredExportArtifacts(env, limit = 25) {
  if (!storageReady(env)) return { ok: false, skipped: true, reason: "EXPORT_RUNTIME_NOT_CONFIGURED" };
  const boundedLimit = Math.max(1, Math.min(Number(limit) || 25, 100));
  const now = new Date().toISOString();
  const expired = await env.DB.prepare(
    "SELECT id,status,artifact_key FROM data_export_jobs WHERE (status='READY' AND expires_at<=?) OR (status IN ('EXPIRED','FAILED','CANCELLED') AND purge_after<=? AND redacted_at IS NULL) ORDER BY expires_at,id LIMIT ?"
  ).bind(now, now, boundedLimit).all();
  let artifactsDeleted = 0;
  let recordsRedacted = 0;
  for (const job of (expired.results || [])) {
    if (job.artifact_key) {
      await env.EXPORT_BUCKET.delete(job.artifact_key);
      artifactsDeleted += 1;
    }
    if (job.status === "READY") {
      await env.DB.prepare(
        "UPDATE data_export_jobs SET status='EXPIRED',artifact_key=NULL,artifact_bytes=NULL,artifact_sha256=NULL,manifest_json=NULL,encryption_key_version=NULL,download_token_hash=NULL,download_expires_at=NULL,download_count=0,lease_token_hash=NULL,lease_expires_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='READY' AND expires_at<=?"
      ).bind(job.id, now).run();
      continue;
    }
    const redacted = await env.DB.prepare(
      "UPDATE data_export_jobs SET requester_user_id=NULL,subject_user_id=NULL,filters_json='{}',cursor_json=NULL,artifact_key=NULL,artifact_bytes=NULL,artifact_sha256=NULL,manifest_json=NULL,encryption_key_version=NULL,download_token_hash=NULL,download_expires_at=NULL,download_count=0,lease_token_hash=NULL,lease_expires_at=NULL,purged_at=CURRENT_TIMESTAMP,redacted_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('EXPIRED','FAILED','CANCELLED') AND redacted_at IS NULL AND purge_after<=?"
    ).bind(job.id, now).run();
    if (Number(redacted?.meta?.changes || 0) === 1) {
      recordsRedacted += 1;
      await env.DB.prepare(
        "INSERT INTO data_export_audit_events(id,job_id,actor_type,event_type,metadata_json) VALUES(?,?,'SYSTEM','PURGE_COMPLETED',?)"
      ).bind(crypto.randomUUID(), job.id, JSON.stringify({ identifiers_redacted: true, artifact_deleted: true })).run();
    }
  }
  return { ok: true, scanned: (expired.results || []).length, artifacts_deleted: artifactsDeleted, records_redacted: recordsRedacted };
}

export async function processDataExportQueueMessage(message, env) {
  const body = message?.body;
  if (!body || body.type !== "EXPORT_JOB" || typeof body.job_id !== "string") {
    message?.ack?.();
    return { ok: false, error: "INVALID_EXPORT_QUEUE_MESSAGE" };
  }
  if (!storageReady(env)) {
    message?.retry?.({ delaySeconds: 60 });
    return { ok: false, error: "EXPORT_RUNTIME_NOT_CONFIGURED" };
  }
  const jobId = body.job_id;
  const leaseToken = b64url(randomBytes(32));
  const leaseHash = await sha256Hex(leaseToken);
  const leaseUntil = new Date(Date.now() + 5 * 60 * 1000).toISOString();
  const claimNow = new Date().toISOString();
  const prior = await env.DB.prepare("SELECT status,lease_expires_at,artifact_key FROM data_export_jobs WHERE id=?").bind(jobId).first();
  const recoverFinalization = prior?.status === "FINALIZING" && prior.lease_expires_at < claimNow;
  if (recoverFinalization && prior.artifact_key) await env.EXPORT_BUCKET.delete(prior.artifact_key);
  const claimed = await env.DB.prepare(
    "UPDATE data_export_jobs SET status='RUNNING',artifact_key=NULL,attempt_count=MIN(attempt_count+1,5),lease_token_hash=?,lease_expires_at=?,heartbeat_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND attempt_count<5 AND (status='QUEUED' OR (status='RETRY_WAIT' AND (next_attempt_at IS NULL OR next_attempt_at<=?)) OR ((status IN ('RUNNING','FINALIZING')) AND lease_expires_at<?))"
  ).bind(leaseHash, leaseUntil, jobId, claimNow, claimNow).run();
  if (Number(claimed?.meta?.changes || 0) !== 1) {
    const current = await env.DB.prepare("SELECT status,attempt_count,lease_expires_at FROM data_export_jobs WHERE id=?").bind(jobId).first();
    if (current?.status === "CANCEL_REQUESTED" && (!current.lease_expires_at || current.lease_expires_at < new Date().toISOString())) {
      await env.DB.prepare("UPDATE data_export_jobs SET status='CANCELLED',lease_token_hash=NULL,lease_expires_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='CANCEL_REQUESTED'").bind(jobId).run();
      message.ack();
    } else if (["RUNNING", "FINALIZING"].includes(current?.status) && Number(current.attempt_count || 0) >= MAX_ATTEMPTS && current.lease_expires_at < new Date().toISOString()) {
      await env.DB.prepare("UPDATE data_export_jobs SET status='FAILED',artifact_key=NULL,lease_token_hash=NULL,lease_expires_at=NULL,error_code='EXPORT_ATTEMPTS_EXHAUSTED',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('RUNNING','FINALIZING') AND lease_expires_at<?").bind(jobId, new Date().toISOString()).run();
      message.ack();
    } else if (current && ["READY", "FAILED", "CANCELLED", "EXPIRED"].includes(current.status)) message.ack();
    else if (current?.status === "RUNNING") message.ack();
    else if (!current) message.ack();
    else message.retry({ delaySeconds: 30 });
    return { ok: false, error: "EXPORT_JOB_NOT_CLAIMED" };
  }

  let artifactKey = null;
  try {
    const job = await env.DB.prepare("SELECT * FROM data_export_jobs WHERE id=? AND lease_token_hash=? AND status='RUNNING'").bind(jobId, leaseHash).first();
    if (!job || job.scope_type !== "PERSONAL" || job.format !== "JSON" || job.schema_version !== EXPORT_CATALOGUE_VERSION || job.categories_json !== '["profile"]') {
      throw new Error("EXPORT_JOB_SCOPE_NOT_SUPPORTED");
    }
    if (!job.expires_at || job.expires_at <= new Date().toISOString()) {
      await env.DB.prepare(
        "UPDATE data_export_jobs SET status='FAILED',artifact_key=NULL,lease_token_hash=NULL,lease_expires_at=NULL,error_code='EXPORT_JOB_EXPIRED',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='RUNNING' AND lease_token_hash=?"
      ).bind(jobId, leaseHash).run();
      message.ack();
      return { ok: false, error: "EXPORT_JOB_EXPIRED" };
    }
    const user = await env.DB.prepare(
      "SELECT id,role,email,first_name,last_name,phone,status,created_at,updated_at FROM users WHERE id=? LIMIT 1"
    ).bind(job.subject_user_id).first();
    if (!user) throw new Error("EXPORT_SUBJECT_NOT_FOUND");
    const plaintext = buildProfileDocument(user);
    const cancelled = await env.DB.prepare("SELECT status FROM data_export_jobs WHERE id=?").bind(jobId).first();
    if (cancelled?.status === "CANCEL_REQUESTED") {
      await env.DB.prepare("UPDATE data_export_jobs SET status='CANCELLED',lease_token_hash=NULL,lease_expires_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='CANCEL_REQUESTED'").bind(jobId).run();
      message.ack();
      return { ok: true, cancelled: true };
    }
    await env.DB.prepare(
      "UPDATE data_export_jobs SET status='FINALIZING',updated_at=CURRENT_TIMESTAMP WHERE id=? AND lease_token_hash=? AND status='RUNNING'"
    ).bind(jobId, leaseHash).run();
    const encrypted = await encryptExportArtifact(plaintext, env.EXPORT_ENCRYPTION_KEY, env.EXPORT_ENCRYPTION_KEY_VERSION);
    artifactKey = "personal-exports/" + jobId + "/" + leaseHash + ".enc";
    const artifactKeyStored = await env.DB.prepare(
      "UPDATE data_export_jobs SET artifact_key=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='FINALIZING' AND lease_token_hash=?"
    ).bind(artifactKey, jobId, leaseHash).run();
    if (Number(artifactKeyStored?.meta?.changes || 0) !== 1) throw new Error("EXPORT_LEASE_LOST");
    const artifactSha = await sha256Hex(encrypted.bytes);
    const manifest = {
      schema: "belybuz.export-manifest",
      schema_version: 1,
      catalogue_version: EXPORT_CATALOGUE_VERSION,
      scope: "PERSONAL",
      categories: ["profile"],
      format: "JSON",
      plaintext_sha256: encrypted.plaintext_sha256,
      plaintext_bytes: encrypted.plaintext_bytes,
      encrypted_sha256: artifactSha,
      encrypted_bytes: encrypted.bytes.byteLength,
      encryption: "AES-256-GCM-ENVELOPE",
      key_version: env.EXPORT_ENCRYPTION_KEY_VERSION
    };
    await env.EXPORT_BUCKET.put(artifactKey, encrypted.bytes, {
      httpMetadata: { contentType: "application/octet-stream", cacheControl: "private, no-store" },
      customMetadata: { job_id: jobId, sha256: artifactSha, key_version: env.EXPORT_ENCRYPTION_KEY_VERSION }
    });
    const storedObject = await env.EXPORT_BUCKET.get(artifactKey);
    if (!storedObject) throw new Error("EXPORT_POST_UPLOAD_READBACK_MISSING");
    const storedBytes = new Uint8Array(await storedObject.arrayBuffer());
    if (storedBytes.byteLength !== encrypted.bytes.byteLength || await sha256Hex(storedBytes) !== artifactSha) {
      throw new Error("EXPORT_POST_UPLOAD_INTEGRITY_FAILED");
    }
    const afterPut = await env.DB.prepare("SELECT status,lease_token_hash FROM data_export_jobs WHERE id=?").bind(jobId).first();
    if (!afterPut || afterPut.lease_token_hash !== leaseHash) throw new Error("EXPORT_LEASE_LOST");
    if (afterPut.status === "CANCEL_REQUESTED") {
      await env.EXPORT_BUCKET.delete(artifactKey);
      await env.DB.prepare("UPDATE data_export_jobs SET status='CANCELLED',artifact_key=NULL,lease_token_hash=NULL,lease_expires_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='CANCEL_REQUESTED' AND lease_token_hash=?").bind(jobId, leaseHash).run();
      message.ack();
      return { ok: true, cancelled: true };
    }
    const readyUntil = new Date(Math.min(Date.now() + DOWNLOAD_TTL_MS, Date.parse(job.expires_at))).toISOString();
    const completed = await env.DB.prepare(
      "UPDATE data_export_jobs SET status='READY',artifact_key=?,artifact_bytes=?,artifact_sha256=?,manifest_json=?,encryption_key_version=?,download_expires_at=?,lease_token_hash=NULL,lease_expires_at=NULL,completed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='FINALIZING' AND lease_token_hash=?"
    ).bind(artifactKey, encrypted.bytes.byteLength, artifactSha, JSON.stringify(manifest), env.EXPORT_ENCRYPTION_KEY_VERSION, readyUntil, jobId, leaseHash).run();
    if (Number(completed?.meta?.changes || 0) !== 1) throw new Error("EXPORT_FINALIZATION_RACE");
    message.ack();
    return { ok: true, job_id: jobId, artifact_sha256: artifactSha };
  } catch (error) {
    if (artifactKey) await env.EXPORT_BUCKET.delete(artifactKey).catch(() => {});
    const latest = await env.DB.prepare("SELECT status,attempt_count,lease_token_hash FROM data_export_jobs WHERE id=?").bind(jobId).first();
    if (latest?.lease_token_hash === leaseHash) {
      if (latest.status === "CANCEL_REQUESTED") {
        await env.DB.prepare("UPDATE data_export_jobs SET status='CANCELLED',artifact_key=NULL,lease_token_hash=NULL,lease_expires_at=NULL,error_code='CANCELLED',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='CANCEL_REQUESTED' AND lease_token_hash=?").bind(jobId, leaseHash).run();
        message.ack();
        return { ok: false, error: "CANCELLED" };
      }
      if (Number(latest.attempt_count || 0) >= MAX_ATTEMPTS) {
        await env.DB.prepare("UPDATE data_export_jobs SET status='FAILED',artifact_key=NULL,lease_token_hash=NULL,lease_expires_at=NULL,error_code='EXPORT_PROCESSING_FAILED',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('RUNNING','FINALIZING') AND lease_token_hash=?").bind(jobId, leaseHash).run();
        message.ack();
      } else {
        await env.DB.prepare("UPDATE data_export_jobs SET status='RETRY_WAIT',artifact_key=NULL,next_attempt_at=?,lease_token_hash=NULL,lease_expires_at=NULL,error_code='EXPORT_TEMPORARY_FAILURE',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('RUNNING','FINALIZING') AND lease_token_hash=?").bind(new Date(Date.now() + 30_000).toISOString(), jobId, leaseHash).run();
        message.retry({ delaySeconds: 30 });
      }
    } else {
      message.retry({ delaySeconds: 30 });
    }
    return { ok: false, error: error?.message || "EXPORT_PROCESSING_FAILED" };
  }
}
