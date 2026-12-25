-- BELYBUZ export jobs: durable, tenant-bound schema foundation.
-- This migration is Preview-canonical only. It creates no remote resources and
-- does not enable any route, Queue consumer, R2 object, or download.
--
-- Identity columns intentionally have no restrictive user/organization FKs:
-- a verified RGPD erasure must be able to redact identifiers without being
-- blocked by historical export/audit references. Runtime authorization MUST
-- resolve active session + membership on every request.

CREATE TABLE IF NOT EXISTS data_export_jobs (
  id TEXT PRIMARY KEY NOT NULL,
  requester_user_id TEXT,
  tenant_id TEXT,
  scope_type TEXT NOT NULL CHECK (scope_type IN ('PERSONAL','ORGANIZATION','DATA_SUBJECT')),
  subject_user_id TEXT,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 16 AND 128),
  request_fingerprint TEXT NOT NULL
    CHECK (length(request_fingerprint)=64 AND request_fingerprint NOT GLOB '*[^0-9a-f]*'),
  schema_version INTEGER NOT NULL DEFAULT 1 CHECK (schema_version > 0),
  format TEXT NOT NULL CHECK (format IN ('JSON','CSV','ZIP')),
  categories_json TEXT NOT NULL CHECK (json_valid(categories_json)),
  filters_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(filters_json)),
  status TEXT NOT NULL DEFAULT 'QUEUED'
    CHECK (status IN ('QUEUED','RUNNING','RETRY_WAIT','FINALIZING','READY','FAILED','CANCEL_REQUESTED','CANCELLED','EXPIRED')),
  snapshot_at TEXT,
  cursor_json TEXT CHECK (cursor_json IS NULL OR json_valid(cursor_json)),
  rows_processed INTEGER NOT NULL DEFAULT 0 CHECK (rows_processed >= 0),
  bytes_processed INTEGER NOT NULL DEFAULT 0 CHECK (bytes_processed >= 0),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 5),
  next_attempt_at TEXT,
  lease_token_hash TEXT CHECK (lease_token_hash IS NULL OR (length(lease_token_hash)=64 AND lease_token_hash NOT GLOB '*[^0-9a-f]*')),
  lease_expires_at TEXT,
  heartbeat_at TEXT,
  artifact_key TEXT,
  artifact_bytes INTEGER CHECK (artifact_bytes IS NULL OR artifact_bytes >= 0),
  artifact_sha256 TEXT CHECK (artifact_sha256 IS NULL OR (length(artifact_sha256)=64 AND artifact_sha256 NOT GLOB '*[^0-9a-f]*')),
  manifest_json TEXT CHECK (manifest_json IS NULL OR json_valid(manifest_json)),
  encryption_key_version TEXT,
  download_token_hash TEXT CHECK (download_token_hash IS NULL OR (length(download_token_hash)=64 AND download_token_hash NOT GLOB '*[^0-9a-f]*')),
  download_expires_at TEXT,
  download_count INTEGER NOT NULL DEFAULT 0 CHECK (download_count BETWEEN 0 AND 5),
  max_downloads INTEGER NOT NULL DEFAULT 1 CHECK (max_downloads BETWEEN 1 AND 5),
  cancel_requested_at TEXT,
  error_code TEXT CHECK (error_code IS NULL OR length(error_code) BETWEEN 1 AND 80),
  retention_policy_version TEXT NOT NULL DEFAULT 'v1',
  expires_at TEXT NOT NULL,
  purge_after TEXT NOT NULL,
  purged_at TEXT,
  redacted_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT,
  CHECK (
    redacted_at IS NOT NULL OR
    (scope_type='PERSONAL' AND tenant_id IS NULL AND requester_user_id IS NOT NULL AND subject_user_id=requester_user_id) OR
    (scope_type='ORGANIZATION' AND tenant_id IS NOT NULL AND requester_user_id IS NOT NULL AND subject_user_id IS NULL) OR
    (scope_type='DATA_SUBJECT' AND requester_user_id IS NOT NULL AND subject_user_id IS NOT NULL)
  ),
  CHECK (
    (status='READY' AND artifact_key IS NOT NULL AND artifact_sha256 IS NOT NULL
      AND artifact_bytes IS NOT NULL AND manifest_json IS NOT NULL
      AND encryption_key_version IS NOT NULL AND download_token_hash IS NOT NULL
      AND download_expires_at IS NOT NULL)
    OR status<>'READY'
  ),
  CHECK ((status IN ('RUNNING','FINALIZING') AND lease_token_hash IS NOT NULL AND lease_expires_at IS NOT NULL)
      OR status NOT IN ('RUNNING','FINALIZING')),
  CHECK ((status='CANCEL_REQUESTED' AND cancel_requested_at IS NOT NULL)
      OR status<>'CANCEL_REQUESTED'),
  CHECK (purged_at IS NULL OR (
    artifact_key IS NULL AND artifact_sha256 IS NULL AND artifact_bytes IS NULL
    AND manifest_json IS NULL AND encryption_key_version IS NULL
    AND download_token_hash IS NULL AND download_expires_at IS NULL
  )),
  CHECK (redacted_at IS NULL OR (
    requester_user_id IS NULL AND subject_user_id IS NULL
    AND filters_json='{}' AND cursor_json IS NULL
    AND artifact_key IS NULL AND artifact_sha256 IS NULL
    AND manifest_json IS NULL AND download_token_hash IS NULL
  ))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_data_export_jobs_idempotency
  ON data_export_jobs(requester_user_id, scope_type, COALESCE(tenant_id,''), idempotency_key)
  WHERE requester_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_data_export_jobs_queue
  ON data_export_jobs(status, next_attempt_at, created_at, id);
CREATE INDEX IF NOT EXISTS idx_data_export_jobs_tenant
  ON data_export_jobs(tenant_id, requester_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_data_export_jobs_subject
  ON data_export_jobs(subject_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_data_export_jobs_expiry
  ON data_export_jobs(status, expires_at, purge_after);

-- Transactional outbox: the job and its dispatch intent are committed together.
-- Queue delivery is at-least-once; consumers must claim jobs idempotently.
CREATE TABLE IF NOT EXISTS data_export_outbox (
  id TEXT PRIMARY KEY NOT NULL,
  job_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('EXPORT_REQUESTED','EXPORT_RETRY')),
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','LEASED','PUBLISHED','FAILED')),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 10),
  available_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  lease_token_hash TEXT CHECK (lease_token_hash IS NULL OR (length(lease_token_hash)=64 AND lease_token_hash NOT GLOB '*[^0-9a-f]*')),
  lease_expires_at TEXT,
  published_at TEXT,
  last_error_code TEXT CHECK (last_error_code IS NULL OR length(last_error_code) BETWEEN 1 AND 80),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(job_id,event_type),
  CHECK ((status='LEASED' AND lease_token_hash IS NOT NULL AND lease_expires_at IS NOT NULL)
      OR status<>'LEASED'),
  CHECK ((status='PUBLISHED' AND published_at IS NOT NULL) OR status<>'PUBLISHED')
);
CREATE INDEX IF NOT EXISTS idx_data_export_outbox_dispatch
  ON data_export_outbox(status, available_at, created_at, id);

CREATE TRIGGER IF NOT EXISTS trg_data_export_outbox_transitions
BEFORE UPDATE OF status ON data_export_outbox
WHEN NEW.status<>OLD.status AND NOT (
  (OLD.status='PENDING' AND NEW.status IN ('LEASED','FAILED')) OR
  (OLD.status='LEASED' AND NEW.status IN ('PUBLISHED','PENDING','FAILED')) OR
  (OLD.status='FAILED' AND NEW.status='PENDING')
)
BEGIN SELECT RAISE(ABORT,'INVALID_DATA_EXPORT_OUTBOX_TRANSITION'); END;

-- Audit metadata deliberately excludes names, email addresses, access tokens,
-- raw filters, download tokens and artifact contents.
CREATE TABLE IF NOT EXISTS data_export_audit_events (
  id TEXT PRIMARY KEY NOT NULL,
  job_id TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('HUMAN','SYSTEM')),
  event_type TEXT NOT NULL CHECK (event_type IN (
    'REQUESTED','CLAIMED','HEARTBEAT','PAGE_COMMITTED','RETRY_SCHEDULED',
    'CANCEL_REQUESTED','CANCELLED','FINALIZATION_STARTED','ARTIFACT_STORED',
    'DOWNLOAD_AUTHORIZED','DOWNLOAD_COMPLETED','EXPIRED','PURGE_COMPLETED',
    'IDENTITY_REDACTED','FAILED'
  )),
  metadata_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata_json)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_data_export_audit_job
  ON data_export_audit_events(job_id, created_at, id);

CREATE TRIGGER IF NOT EXISTS trg_data_export_job_initial_state
BEFORE INSERT ON data_export_jobs
WHEN NEW.status<>'QUEUED' OR NEW.attempt_count<>0 OR NEW.rows_processed<>0 OR NEW.bytes_processed<>0
BEGIN SELECT RAISE(ABORT,'DATA_EXPORT_JOB_MUST_START_QUEUED'); END;

CREATE TRIGGER IF NOT EXISTS trg_data_export_job_identity_immutable
BEFORE UPDATE ON data_export_jobs
WHEN NEW.id<>OLD.id
  OR NEW.scope_type<>OLD.scope_type
  OR COALESCE(NEW.tenant_id,'')<>COALESCE(OLD.tenant_id,'')
  OR NEW.idempotency_key<>OLD.idempotency_key
  OR NEW.request_fingerprint<>OLD.request_fingerprint
  OR NEW.schema_version<>OLD.schema_version
  OR NEW.format<>OLD.format
  OR NEW.categories_json<>OLD.categories_json
  OR NEW.created_at<>OLD.created_at
  OR ((NEW.requester_user_id IS NOT OLD.requester_user_id OR NEW.subject_user_id IS NOT OLD.subject_user_id)
      AND NOT (OLD.redacted_at IS NULL AND NEW.redacted_at IS NOT NULL
        AND NEW.requester_user_id IS NULL AND NEW.subject_user_id IS NULL))
BEGIN SELECT RAISE(ABORT,'DATA_EXPORT_JOB_IDENTITY_IMMUTABLE'); END;

CREATE TRIGGER IF NOT EXISTS trg_data_export_job_status_transitions
BEFORE UPDATE OF status ON data_export_jobs
WHEN NEW.status<>OLD.status AND NOT (
  (OLD.status='QUEUED' AND NEW.status IN ('RUNNING','CANCELLED','FAILED')) OR
  (OLD.status='RUNNING' AND NEW.status IN ('RETRY_WAIT','FINALIZING','CANCEL_REQUESTED','FAILED')) OR
  (OLD.status='RETRY_WAIT' AND NEW.status IN ('RUNNING','CANCELLED','FAILED')) OR
  (OLD.status='FINALIZING' AND NEW.status IN ('RUNNING','READY','RETRY_WAIT','FAILED','CANCEL_REQUESTED')) OR
  (OLD.status='CANCEL_REQUESTED' AND NEW.status IN ('CANCELLED','FAILED')) OR
  (OLD.status='READY' AND NEW.status='EXPIRED')
)
BEGIN SELECT RAISE(ABORT,'INVALID_DATA_EXPORT_JOB_TRANSITION'); END;

CREATE TRIGGER IF NOT EXISTS trg_data_export_job_audit_insert
AFTER INSERT ON data_export_jobs
BEGIN
  INSERT INTO data_export_audit_events(id,job_id,actor_type,event_type,metadata_json)
  VALUES(lower(hex(randomblob(16))),NEW.id,'HUMAN','REQUESTED',
    json_object('scope_type',NEW.scope_type,'format',NEW.format,'schema_version',NEW.schema_version));
  INSERT INTO data_export_outbox(id,job_id,event_type)
  VALUES(lower(hex(randomblob(16))),NEW.id,'EXPORT_REQUESTED');
END;

CREATE TRIGGER IF NOT EXISTS trg_data_export_job_audit_status
AFTER UPDATE OF status ON data_export_jobs
WHEN NEW.status<>OLD.status
BEGIN
  INSERT INTO data_export_audit_events(id,job_id,actor_type,event_type,metadata_json)
  VALUES(lower(hex(randomblob(16))),NEW.id,'SYSTEM',
    CASE NEW.status
      WHEN 'CANCEL_REQUESTED' THEN 'CANCEL_REQUESTED'
      WHEN 'CANCELLED' THEN 'CANCELLED'
      WHEN 'READY' THEN 'ARTIFACT_STORED'
      WHEN 'EXPIRED' THEN 'EXPIRED'
      WHEN 'FAILED' THEN 'FAILED'
      WHEN 'RETRY_WAIT' THEN 'RETRY_SCHEDULED'
      WHEN 'FINALIZING' THEN 'FINALIZATION_STARTED'
      WHEN 'RUNNING' THEN 'CLAIMED'
      ELSE 'HEARTBEAT'
    END,json_object('from',OLD.status,'to',NEW.status));
END;

CREATE TRIGGER IF NOT EXISTS trg_data_export_job_audit_redaction
AFTER UPDATE OF redacted_at ON data_export_jobs
WHEN OLD.redacted_at IS NULL AND NEW.redacted_at IS NOT NULL
BEGIN
  INSERT INTO data_export_audit_events(id,job_id,actor_type,event_type,metadata_json)
  VALUES(lower(hex(randomblob(16))),NEW.id,'SYSTEM','IDENTITY_REDACTED',
    json_object('redacted',true,'artifact_purged',NEW.purged_at IS NOT NULL));
END;

CREATE TRIGGER IF NOT EXISTS trg_data_export_audit_no_update
BEFORE UPDATE ON data_export_audit_events
BEGIN SELECT RAISE(ABORT,'DATA_EXPORT_AUDIT_APPEND_ONLY'); END;
CREATE TRIGGER IF NOT EXISTS trg_data_export_audit_no_delete
BEFORE DELETE ON data_export_audit_events
BEGIN SELECT RAISE(ABORT,'DATA_EXPORT_AUDIT_APPEND_ONLY'); END;

CREATE TRIGGER IF NOT EXISTS trg_data_export_job_no_delete
BEFORE DELETE ON data_export_jobs
BEGIN SELECT RAISE(ABORT,'DATA_EXPORT_JOB_TOMBSTONE_REQUIRED'); END;
