const MAX_SCANNER_RESPONSE_BYTES = 16 * 1024;
const MAX_EVIDENCE_BYTES = 10 * 1024 * 1024;
// Allow cold Container startup plus the bounded ClamAV scan window.
const DEFAULT_TIMEOUT_MS = 30_000;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "application/pdf"]);
const HEX_64 = /^[a-f0-9]{64}$/;
const ID = /^[A-Za-z0-9_-]{1,128}$/;

function failure(code) {
  return { ok: false, code };
}

function decodeBase64Url(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(value)) return null;
  try {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/") + "=";
    const binary = atob(base64);
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

export function canonicalHomeServiceScannerAttestationPayload(value) {
  return JSON.stringify([
    value.protocol_version,
    value.organization_id,
    value.intent_id,
    value.object_id,
    value.size_bytes,
    value.verdict,
    value.sha256,
    value.detected_mime,
    value.scanner_name,
    value.scanner_version,
    value.engine_version,
    value.signature_database_version,
    value.signature_database_updated_at,
    value.scanned_at
  ]);
}

async function digestHex(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function readBoundedJson(response, maxBytes = MAX_SCANNER_RESPONSE_BYTES) {
  const declaredLength = Number(response.headers.get("content-length") || 0);
  if (declaredLength > maxBytes || !response.body) return null;
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        try { await reader.cancel(); } catch {}
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
}

/**
 * Verify a scanner-worker HMAC attestation. The signed canonical payload is a
 * JSON array with a fixed field order; see docs/home-service-evidence-scanner-contract.md.
 */
export async function verifyHomeServiceScannerAttestation({
  attestation,
  key,
  expected,
  now = Date.now(),
  maxAgeMs = 10 * 60 * 1000,
  maxFutureSkewMs = 60 * 1000
}) {
  if (!attestation || typeof attestation !== "object" || typeof key !== "string" || new TextEncoder().encode(key).byteLength < 32) {
    return failure("HOME_SERVICE_SCANNER_ATTESTATION_CONFIG_INVALID");
  }
  const fields = [
    "organization_id", "intent_id", "object_id", "verdict", "sha256",
    "detected_mime", "scanner_name", "scanner_version", "engine_version",
    "signature_database_version", "signature_database_updated_at", "scanned_at", "signature"
  ];
  if (fields.some((field) => typeof attestation[field] !== "string" || !attestation[field])) {
    return failure("HOME_SERVICE_SCANNER_ATTESTATION_INCOMPLETE");
  }
  if (attestation.protocol_version !== 1) return failure("HOME_SERVICE_SCANNER_PROTOCOL_UNSUPPORTED");
  if (!Number.isInteger(attestation.size_bytes) || attestation.size_bytes < 1 ||
      attestation.size_bytes !== expected.sizeBytes) {
    return failure("HOME_SERVICE_SCANNER_SIZE_MISMATCH");
  }
  if (attestation.organization_id !== expected.organizationId ||
      attestation.intent_id !== expected.intentId ||
      attestation.object_id !== expected.objectId) {
    return failure("HOME_SERVICE_SCANNER_RESOURCE_MISMATCH");
  }
  if (!HEX_64.test(attestation.sha256) ||
      (expected.expectedSha256 && attestation.sha256 !== expected.expectedSha256)) {
    return failure("HOME_SERVICE_EVIDENCE_CHECKSUM_MISMATCH");
  }
  if (!ALLOWED_MIME.has(attestation.detected_mime) ||
      attestation.detected_mime !== expected.declaredMime) {
    return failure("HOME_SERVICE_EVIDENCE_MIME_MISMATCH");
  }
  if (attestation.scanner_name.length > 128 ||
      attestation.scanner_version.length > 128 ||
      attestation.engine_version.length > 128 ||
      attestation.signature_database_version.length > 128) {
    return failure("HOME_SERVICE_SCANNER_METADATA_INVALID");
  }
  const scannedAt = Date.parse(attestation.scanned_at);
  if (!Number.isFinite(scannedAt) || scannedAt > now + maxFutureSkewMs || now - scannedAt > maxAgeMs) {
    return failure("HOME_SERVICE_SCANNER_ATTESTATION_STALE");
  }
  const signatureDatabaseUpdatedAt = Date.parse(attestation.signature_database_updated_at);
  if (!Number.isFinite(signatureDatabaseUpdatedAt) ||
      signatureDatabaseUpdatedAt > now + maxFutureSkewMs ||
      now - signatureDatabaseUpdatedAt > 24 * 60 * 60 * 1000) {
    return failure("HOME_SERVICE_SCANNER_SIGNATURE_DATABASE_STALE");
  }
  const signature = decodeBase64Url(attestation.signature);
  if (!signature) return failure("HOME_SERVICE_SCANNER_ATTESTATION_INVALID");
  const payload = new TextEncoder().encode(canonicalHomeServiceScannerAttestationPayload(attestation));
  try {
    const cryptoKey = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(key),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const valid = await crypto.subtle.verify("HMAC", cryptoKey, signature, payload);
    if (!valid) return failure("HOME_SERVICE_SCANNER_ATTESTATION_INVALID");
  } catch {
    return failure("HOME_SERVICE_SCANNER_ATTESTATION_INVALID");
  }
  const attestationHash = await digestHex(signature);
  const result = {
    organization_id: attestation.organization_id,
    intent_id: attestation.intent_id,
    object_id: attestation.object_id,
    size_bytes: attestation.size_bytes,
    verdict: attestation.verdict,
    sha256: attestation.sha256,
    detected_mime: attestation.detected_mime,
    scanner_name: attestation.scanner_name,
    scanner_version: attestation.scanner_version,
    engine_version: attestation.engine_version,
    signature_database_version: attestation.signature_database_version,
    signature_database_updated_at: new Date(signatureDatabaseUpdatedAt).toISOString(),
    scanned_at: new Date(scannedAt).toISOString(),
    attestation_sha256: attestationHash
  };
  if (attestation.verdict === "CLEAN") return { ok: true, attestation: result };
  if (attestation.verdict === "MALICIOUS") return { ok: false, code: "HOME_SERVICE_EVIDENCE_MALICIOUS", attestation: result };
  if (attestation.verdict === "ERROR") return { ok: false, code: "HOME_SERVICE_SCANNER_ERROR", attestation: result };
  return failure("HOME_SERVICE_SCANNER_VERDICT_UNKNOWN");
}

/**
 * Scan one already-quarantined private R2 object through an authenticated
 * internal Worker service binding. Missing dependencies and all uncertainty
 * fail closed; this helper never promotes a database object by itself.
 */
export async function scanHomeServiceEvidence({
  env,
  organizationId,
  intentId,
  objectId,
  objectKey,
  declaredMime,
  maxBytes,
  expectedSha256 = null,
  now = Date.now(),
  timeoutMs = DEFAULT_TIMEOUT_MS
}) {
  if (!ID.test(organizationId || "") || !ID.test(intentId || "") || !ID.test(objectId || "")) {
    return failure("HOME_SERVICE_EVIDENCE_RESOURCE_INVALID");
  }
  if (!ALLOWED_MIME.has(declaredMime) || !Number.isInteger(maxBytes) || maxBytes < 1 || maxBytes > MAX_EVIDENCE_BYTES) {
    return failure("HOME_SERVICE_EVIDENCE_LIMIT_INVALID");
  }
  if (expectedSha256 !== null && !HEX_64.test(expectedSha256)) {
    return failure("HOME_SERVICE_EVIDENCE_CHECKSUM_INVALID");
  }
  const prefix = `quarantine/${organizationId}/${intentId}/`;
  if (typeof objectKey !== "string" || !objectKey.startsWith(prefix) || objectKey.length <= prefix.length || objectKey.includes("..") || objectKey.includes(String.fromCharCode(92))) {
    return failure("HOME_SERVICE_EVIDENCE_OBJECT_KEY_INVALID");
  }
  if (!env?.HOME_SERVICE_EVIDENCE || typeof env.HOME_SERVICE_EVIDENCE.get !== "function") {
    return failure("HOME_SERVICE_EVIDENCE_STORAGE_UNAVAILABLE");
  }
  if (!env?.HOME_SERVICE_EVIDENCE_SCANNER || typeof env.HOME_SERVICE_EVIDENCE_SCANNER.fetch !== "function") {
    return failure("HOME_SERVICE_SCANNER_UNAVAILABLE");
  }
  if (typeof env.HOME_SERVICE_SCANNER_ATTESTATION_KEY !== "string" || new TextEncoder().encode(env.HOME_SERVICE_SCANNER_ATTESTATION_KEY).byteLength < 32) {
    return failure("HOME_SERVICE_SCANNER_ATTESTATION_KEY_MISSING");
  }
  let object;
  try {
    object = await env.HOME_SERVICE_EVIDENCE.get(objectKey);
  } catch {
    return failure("HOME_SERVICE_EVIDENCE_STORAGE_UNAVAILABLE");
  }
  if (!object) return failure("HOME_SERVICE_EVIDENCE_OBJECT_NOT_FOUND");
  if (!object.body || typeof object.body.getReader !== "function") {
    return failure("HOME_SERVICE_EVIDENCE_OBJECT_BODY_INVALID");
  }
  if (!Number.isInteger(object.size) || object.size < 1 || object.size > maxBytes || object.size > MAX_EVIDENCE_BYTES) {
    return failure("HOME_SERVICE_EVIDENCE_SIZE_INVALID");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort("scanner timeout"), timeoutMs);
  try {
    const response = await env.HOME_SERVICE_EVIDENCE_SCANNER.fetch("https://evidence-scanner.internal/v1/scan", {
      method: "POST",
      headers: {
        "content-type": "application/octet-stream",
        "x-belybuz-organization-id": organizationId,
        "x-belybuz-intent-id": intentId,
        "x-belybuz-object-id": objectId,
        "x-belybuz-declared-mime": declaredMime,
        "x-belybuz-expected-sha256": expectedSha256 || "",
        "x-belybuz-max-bytes": String(maxBytes)
      },
      body: object.body,
      signal: controller.signal
    });
    if (!response?.ok) return failure("HOME_SERVICE_SCANNER_HTTP_FAILURE");
    if (!(response.headers.get("content-type") || "").toLowerCase().includes("application/json")) {
      return failure("HOME_SERVICE_SCANNER_RESPONSE_INVALID");
    }
    // Keep the deadline active until the complete bounded response body has
    // been consumed and authenticated, not merely until response headers arrive.
    const attestation = await readBoundedJson(response);
    if (controller.signal.aborted) return failure("HOME_SERVICE_SCANNER_TIMEOUT");
    if (!attestation) return failure("HOME_SERVICE_SCANNER_RESPONSE_INVALID");
    return await verifyHomeServiceScannerAttestation({
      attestation,
      key: env.HOME_SERVICE_SCANNER_ATTESTATION_KEY,
      expected: { organizationId, intentId, objectId, declaredMime, expectedSha256, sizeBytes: object.size },
      now
    });
  } catch {
    return failure(controller.signal.aborted ? "HOME_SERVICE_SCANNER_TIMEOUT" : "HOME_SERVICE_SCANNER_UNAVAILABLE");
  } finally {
    clearTimeout(timer);
  }
}
