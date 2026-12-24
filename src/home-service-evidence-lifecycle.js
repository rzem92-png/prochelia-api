import { scanHomeServiceEvidence } from "./home-service-evidence-scanner.js";

const MAX_SCAN_ATTEMPTS = 10;
const SCAN_LEASE_MS = 2 * 60 * 1000;

function failure(code, status = 503) {
  return { ok: false, code, status };
}

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function sha256Base64url(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return base64url(new Uint8Array(digest));
}

function randomLeaseToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64url(bytes);
}

async function loadEvidenceRow(db, organizationId, intentId) {
  return db.prepare(`
    SELECT i.id AS intent_id,i.organization_id,i.status AS intent_status,i.expires_at,
           i.declared_mime,i.max_bytes,i.expected_sha256,
           o.id AS object_id,o.object_key,o.byte_size,o.declared_mime AS object_declared_mime,
           o.etag,o.status AS object_status,o.scan_status,o.scan_lease_token_hash,
           o.scan_lease_expires_at,o.scan_attempt_count
      FROM home_service_evidence_intents i
      JOIN home_service_evidence_objects o
        ON o.organization_id=i.organization_id AND o.intent_id=i.id
     WHERE i.organization_id=? AND i.id=?
     LIMIT 1
  `).bind(organizationId, intentId).first();
}

async function releaseLease(db, organizationId, objectId, leaseHash) {
  try {
    await db.prepare(`
      UPDATE home_service_evidence_objects
         SET scan_lease_token_hash=NULL,scan_lease_expires_at=NULL
       WHERE organization_id=? AND id=? AND status='SCANNING'
         AND scan_lease_token_hash=?
    `).bind(organizationId, objectId, leaseHash).run();
  } catch {
    // A lease that cannot be released expires naturally; it never grants VERIFIED.
  }
}

/**
 * Claim one bounded scanner lease, scan an immutable private R2 object, re-check
 * its ETag/size, and atomically promote the D1 object + intent from the signed
 * attestation. Infrastructure failures release the lease and leave SCANNING so
 * another invocation can safely retry. No route or client token is created here.
 */
export async function scanAndPromoteHomeServiceEvidence({
  env,
  organizationId,
  intentId,
  now = Date.now(),
  leaseMs = SCAN_LEASE_MS
}) {
  if (!env?.DB) return failure("DATABASE_UNAVAILABLE");
  if (!env?.HOME_SERVICE_EVIDENCE || typeof env.HOME_SERVICE_EVIDENCE.head !== "function") {
    return failure("HOME_SERVICE_EVIDENCE_STORAGE_UNAVAILABLE");
  }
  if (!env?.HOME_SERVICE_EVIDENCE_SCANNER || typeof env.HOME_SERVICE_EVIDENCE_SCANNER.fetch !== "function") {
    return failure("HOME_SERVICE_SCANNER_UNAVAILABLE");
  }
  if (typeof env.HOME_SERVICE_SCANNER_ATTESTATION_KEY !== "string" ||
      new TextEncoder().encode(env.HOME_SERVICE_SCANNER_ATTESTATION_KEY).byteLength < 32) {
    return failure("HOME_SERVICE_SCANNER_ATTESTATION_KEY_MISSING");
  }
  if (!Number.isInteger(leaseMs) || leaseMs < 1_000 || leaseMs > 10 * 60 * 1000) {
    return failure("HOME_SERVICE_EVIDENCE_SCAN_LEASE_INVALID", 400);
  }

  let row;
  try {
    row = await loadEvidenceRow(env.DB, organizationId, intentId);
  } catch {
    return failure("HOME_SERVICE_EVIDENCE_SCHEMA_NOT_READY");
  }
  if (!row) return failure("HOME_SERVICE_EVIDENCE_NOT_FOUND", 404);
  if (row.intent_status === "VERIFIED" && row.object_status === "VERIFIED") {
    return { ok: true, status: "VERIFIED", idempotent: true };
  }
  if (row.intent_status === "REJECTED" || row.object_status === "REJECTED") {
    return failure("HOME_SERVICE_EVIDENCE_REJECTED", 409);
  }
  const expiresAt = Date.parse(row.expires_at);
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return failure("HOME_SERVICE_EVIDENCE_INTENT_EXPIRED", 410);
  if (row.byte_size < 1 || row.byte_size > row.max_bytes ||
      row.object_declared_mime !== row.declared_mime ||
      typeof row.etag !== "string" || !row.etag) {
    return failure("HOME_SERVICE_EVIDENCE_OBJECT_METADATA_INVALID", 409);
  }

  const rawLeaseToken = randomLeaseToken();
  const leaseHash = await sha256Base64url(rawLeaseToken);
  const leaseExpiresAt = new Date(now + leaseMs).toISOString();
  try {
    if (row.intent_status === "UPLOADED" && row.object_status === "QUARANTINED") {
      await env.DB.batch([
        env.DB.prepare(`
          UPDATE home_service_evidence_objects
             SET status='SCANNING',scan_lease_token_hash=?,scan_lease_expires_at=?,
                 scan_attempt_count=scan_attempt_count+1
           WHERE organization_id=? AND id=? AND status='QUARANTINED'
             AND scan_attempt_count<?
             AND EXISTS (
               SELECT 1 FROM home_service_evidence_intents i
                WHERE i.organization_id=? AND i.id=? AND i.status='UPLOADED'
                  AND julianday(i.expires_at)>julianday('now')
             )
        `).bind(leaseHash, leaseExpiresAt, organizationId, row.object_id, MAX_SCAN_ATTEMPTS, organizationId, intentId),
        env.DB.prepare(`
          UPDATE home_service_evidence_intents
             SET status='SCANNING',updated_by_user_id=NULL,updated_at=CURRENT_TIMESTAMP
           WHERE organization_id=? AND id=? AND status='UPLOADED'
             AND EXISTS (
               SELECT 1 FROM home_service_evidence_objects o
                WHERE o.organization_id=? AND o.intent_id=? AND o.status='SCANNING'
             )
        `).bind(organizationId, intentId, organizationId, intentId)
      ]);
    } else if (row.intent_status === "SCANNING" && row.object_status === "SCANNING") {
      await env.DB.prepare(`
        UPDATE home_service_evidence_objects
           SET scan_lease_token_hash=?,scan_lease_expires_at=?,
               scan_attempt_count=scan_attempt_count+1
         WHERE organization_id=? AND id=? AND status='SCANNING'
           AND scan_attempt_count<?
           AND (scan_lease_token_hash IS NULL OR julianday(scan_lease_expires_at)<=julianday('now'))
           AND julianday(?)>julianday('now')
      `).bind(leaseHash, leaseExpiresAt, organizationId, row.object_id, MAX_SCAN_ATTEMPTS, leaseExpiresAt).run();
    } else {
      return failure("HOME_SERVICE_EVIDENCE_STATE_CONFLICT", 409);
    }
  } catch {
    return failure("HOME_SERVICE_EVIDENCE_SCAN_CLAIM_FAILED", 409);
  }

  try {
    row = await loadEvidenceRow(env.DB, organizationId, intentId);
  } catch {
    await releaseLease(env.DB, organizationId, row.object_id, leaseHash);
    return failure("HOME_SERVICE_EVIDENCE_SCHEMA_NOT_READY");
  }
  if (!row || row.scan_lease_token_hash !== leaseHash ||
      row.intent_status !== "SCANNING" || row.object_status !== "SCANNING") {
    if (row?.scan_attempt_count >= MAX_SCAN_ATTEMPTS) {
      return failure("HOME_SERVICE_EVIDENCE_SCAN_ATTEMPTS_EXHAUSTED", 409);
    }
    return failure("HOME_SERVICE_EVIDENCE_SCAN_LEASE_BUSY", 409);
  }

  let before;
  try {
    before = await env.HOME_SERVICE_EVIDENCE.head(row.object_key);
  } catch {
    await releaseLease(env.DB, organizationId, row.object_id, leaseHash);
    return failure("HOME_SERVICE_EVIDENCE_STORAGE_UNAVAILABLE");
  }
  if (!before || before.etag !== row.etag || before.size !== row.byte_size) {
    await releaseLease(env.DB, organizationId, row.object_id, leaseHash);
    return failure("HOME_SERVICE_EVIDENCE_OBJECT_CHANGED", 409);
  }

  const scan = await scanHomeServiceEvidence({
    env,
    organizationId,
    intentId,
    objectId: row.object_id,
    objectKey: row.object_key,
    declaredMime: row.declared_mime,
    maxBytes: row.max_bytes,
    expectedSha256: row.expected_sha256 || null,
    now
  });

  let after;
  try {
    after = await env.HOME_SERVICE_EVIDENCE.head(row.object_key);
  } catch {
    await releaseLease(env.DB, organizationId, row.object_id, leaseHash);
    return failure("HOME_SERVICE_EVIDENCE_STORAGE_UNAVAILABLE");
  }
  if (!after || after.etag !== before.etag || after.etag !== row.etag ||
      after.size !== before.size || after.size !== row.byte_size) {
    await releaseLease(env.DB, organizationId, row.object_id, leaseHash);
    return failure("HOME_SERVICE_EVIDENCE_OBJECT_CHANGED", 409);
  }
  if (!scan.attestation) {
    await releaseLease(env.DB, organizationId, row.object_id, leaseHash);
    return failure(scan.code || "HOME_SERVICE_SCANNER_UNAVAILABLE");
  }

  const attestation = scan.attestation;
  const clean = scan.ok === true && attestation.verdict === "CLEAN";
  const targetStatus = clean ? "VERIFIED" : "REJECTED";
  const targetScanStatus = attestation.verdict;
  try {
    await env.DB.batch([
      env.DB.prepare(`
        UPDATE home_service_evidence_objects
           SET status=?,scan_status=?,detected_mime=?,sha256=?,scanner_name=?,
               scanner_version=?,scanner_engine_version=?,scanner_signature_version=?,
               scanner_signature_updated_at=?,scanner_attestation_sha256=?,scanned_at=?,
               scan_lease_token_hash=NULL,scan_lease_expires_at=NULL
         WHERE organization_id=? AND id=? AND status='SCANNING'
           AND scan_lease_token_hash=?
      `).bind(
        targetStatus,targetScanStatus,attestation.detected_mime,attestation.sha256,
        attestation.scanner_name,attestation.scanner_version,attestation.engine_version,
        attestation.signature_database_version,attestation.signature_database_updated_at,
        attestation.attestation_sha256,attestation.scanned_at,
        organizationId,row.object_id,leaseHash
      ),
      env.DB.prepare(`
        UPDATE home_service_evidence_intents
           SET status=?,updated_by_user_id=NULL,updated_at=CURRENT_TIMESTAMP
         WHERE organization_id=? AND id=? AND status='SCANNING'
           AND EXISTS (
             SELECT 1 FROM home_service_evidence_objects o
              WHERE o.organization_id=? AND o.intent_id=? AND o.status=?
           )
      `).bind(targetStatus,organizationId,intentId,organizationId,intentId,targetStatus)
    ]);
  } catch {
    await releaseLease(env.DB, organizationId, row.object_id, leaseHash);
    return failure("HOME_SERVICE_EVIDENCE_PROMOTION_FAILED");
  }

  let committed;
  try {
    committed = await loadEvidenceRow(env.DB, organizationId, intentId);
  } catch {
    return failure("HOME_SERVICE_EVIDENCE_SCHEMA_NOT_READY");
  }
  if (!committed || committed.intent_status !== targetStatus || committed.object_status !== targetStatus ||
      committed.scan_status !== targetScanStatus || committed.scan_lease_token_hash !== null) {
    return failure("HOME_SERVICE_EVIDENCE_PROMOTION_NOT_COMMITTED", 409);
  }

  return clean
    ? { ok: true, status: "VERIFIED", object_id: row.object_id, attestation_sha256: attestation.attestation_sha256 }
    : { ok: false, status: "REJECTED", code: scan.code || "HOME_SERVICE_EVIDENCE_REJECTED" };
}
