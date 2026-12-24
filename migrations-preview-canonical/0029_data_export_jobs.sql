-- BELYBUZ export jobs — durable, tenant-bound orchestration foundation.
-- Preview-canonical only. No runtime routes or remote D1 application are enabled by this migration.
CREATE TABLE IF NOT EXISTS data_export_jobs (
  id TEXT PRIMARY KEY NOT NULL,
  requester_user_id TEXT NOT NULL,
  tenant_id TEXT,
  scope_type TEXT NOT NULL CHECK (scope_type IN ('PERSONAL','ORGANIZATION','DATA_SUBJECT')),
  subject_user_id TEXT,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 16 AND 128),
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
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  lease_token_hash TEXT CHECK (lease_token_hash IS NULL OR (length(lease_token_hash)=64 AND lease_token_hash NOT GLOB '*[^0-9a-f]*')),
  lease_expires_at TEXT,
  heartbeat_at TEXT,
  artifact_key TEXT,
  artifact_format TEXT,
  artifact_bytes INTEGER CHECK (artifact_bytes IS NULL OR artifact_bytes >= 0),
  artifact_sha256 TEXT CHECK (artifact_sha256 IS NULL OR (length(artifact_sha256)=64 AND artifact_sha256 NOT GLOB '*[^0-9a-f]*')),
  manifest_json TEXT CHECK (manifest_json IS NULL OR json_valid(manifest_json)),
  encryption_key_version TEXT,
  download_token_hash TEXT CHECK (download_token_hash IS NULL OR (length(download_token_hash)=64 AND download_token_hash NOT GLOB '*[^0-9a-f]*')),
  download_expires_at TEXT,
  download_count INTEGER NOT NULL DEFAULT 0 CHECK (download_count >= 0),
  max_downloads INTEGER NOT NULL DEFAULT 1 CHECK (max_downloads BETWEEN 1 AND 10),
  cancel_requested_at TEXT,
  error_code TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT,
  expires_at TEXT NOT NULL,
  purged_at TEXT,
  FOREIGN KEY (requester_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  FOREIGN KEY (subject_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  CHECK (
    (scope_type='PERSONAL' AND tenant_id IS NULL AND subject_user_id=requester_user_id) OR
    (scope_type='ORGANIZATION' AND tenant_id IS NOT NULL AND subject_user_id IS NULL) OR
    (scope_type='DATA_SUBJECT' AND subject_user_id IS NOT NULL)
  ),
  CHECK (
    (status IN ('READY','EXPIRED') AND artifact_key IS NOT NULL AND artifact_sha256 IS NOT NULL
      AND artifact_bytes IS NOT NULL AND manifest_json IS NOT NULL AND encryption_key_version IS NOT NULL)
    OR status NOT IN ('READY','EXPIRED')
  ),
  CHECK ((status='RUNNING' AND lease_token_hash IS NOT NULL AND lease_expires_at IS NOT NULL)
      OR status<>'RUNNING'),
  CHECK ((status='CANCEL_REQUESTED' AND cancel_requested_at IS NOT NULL)
      OR status<>'CANCEL_REQUESTED'),
  CHECK (purged_at IS NULL OR status IN ('EXPIRED','CANCELLED','FAILED'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_data_export_jobs_idempotency
  ON data_export_jobs(requester_user_id, scope_type, COALESCE(tenant_id,''), idempotency_key);
CREATE INDEX IF NOT EXISTS idx_data_export_jobs_queue
  ON data_export_jobs(status, created_at, id);
CREATE INDEX IF NOT EXISTS idx_data_export_jobs_tenant
  ON data_export_jobs(tenant_id, requester_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_data_export_jobs_subject
  ON data_export_jobs(subject_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_data_export_jobs_expiry
  ON data_export_jobs(status, expires_at);

CREATE TABLE IF NOT EXISTS data_export_audit_events (
  id TEXT PRIMARY KEY NOT NULL,
  export_job_id TEXT NOT NULL,
  requester_user_id TEXT NOT NULL,
  tenant_id TEXT,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('HUMAN','SYSTEM')),
  actor_user_id TEXT,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'REQUESTED','AUTHORIZED','DENIED','CLAIMED','HEARTBEAT','PAGE_COMMITTED',
    'RETRY_SCHEDULED','CANCEL_REQUESTED','CANCELLED','FINALIZATION_STARTED',
    'ARTIFACT_STORED','DOWNLOAD_AUTHORIZED','DOWNLOAD_COMPLETED',
    'EXPIRED','PURGE_COMPLETED','FAILED'
  )),
  metadata_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata_json)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (export_job_id) REFERENCES data_export_jobs(id) ON DELETE RESTRICT,
  FOREIGN KEY (requester_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CHECK ((actor_type='HUMAN' AND actor_user_id IS NOT NULL) OR (actor_type='SYSTEM' AND actor_user_id IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_data_export_audit_job
  ON data_export_audit_events(export_job_id, created_at, id);
CREATE INDEX IF NOT EXISTS idx_data_export_audit_tenant
  ON data_export_audit_events(tenant_id, created_at);

CREATE TRIGGER IF NOT EXISTS trg_data_export_job_initial_state
BEFORE INSERT ON data_export_jobs
WHEN NEW.status<>'QUEUED' OR NEW.attempt_count<>0 OR NEW.rows_processed<>0 OR NEW.bytes_processed<>0
BEGIN SELECT RAISE(ABORT,'DATA_EXPORT_JOB_MUST_START_QUEUED'); END;

CREATE TRIGGER IF NOT EXISTS trg_data_export_job_identity_immutable
BEFORE UPDATE ON data_export_jobs
WHEN NEW.id<>OLD.id OR NEW.requester_user_id<>OLD.requester_user_id
  OR COALESCE(NEW.tenant_id,'')<>COALESCE(OLD.tenant_id,'')
  OR NEW.scope_type<>OLD.scope_type OR COALESCE(NEW.subject_user_id,'')<>COALESCE(OLD.subject_user_id,'')
  OR NEW.idempotency_key<>OLD.idempotency_key OR NEW.schema_version<>OLD.schema_version
  OR NEW.format<>OLD.format OR NEW.categories_json<>OLD.categories_json
  OR NEW.filters_json<>OLD.filters_json OR NEW.created_at<>OLD.created_at
BEGIN SELECT RAISE(ABORT,'DATA_EXPORT_JOB_IDENTITY_IMMUTABLE'); END;

CREATE TRIGGER IF NOT EXISTS trg_data_export_job_status_transitions
BEFORE UPDATE OF status ON data_export_jobs
WHEN NEW.status<>OLD.status AND NOT (
  (OLD.status='QUEUED' AND NEW.status IN ('RUNNING','CANCELLED','FAILED')) OR
  (OLD.status='RUNNING' AND NEW.status IN ('RETRY_WAIT','FINALIZING','CANCEL_REQUESTED','FAILED')) OR
  (OLD.status='RETRY_WAIT' AND NEW.status IN ('RUNNING','CANCELLED','FAILED')) OR
  (OLD.status='FINALIZING' AND NEW.status IN ('READY','RETRY_WAIT','FAILED','CANCEL_REQUESTED')) OR
  (OLD.status='CANCEL_REQUESTED' AND NEW.status IN ('CANCELLED','FAILED')) OR
  (OLD.status='READY' AND NEW.status='EXPIRED')
)
BEGIN SELECT RAISE(ABORT,'INVALID_DATA_EXPORT_JOB_TRANSITION'); END;

CREATE TRIGGER IF NOT EXISTS trg_data_export_job_audit_insert
AFTER INSERT ON data_export_jobs
BEGIN
  INSERT INTO data_export_audit_events
    (id,export_job_id,requester_user_id,tenant_id,actor_type,actor_user_id,event_type,metadata_json)
  VALUES
    (lower(hex(randomblob(16))),NEW.id,NEW.requester_user_id,NEW.tenant_id,'HUMAN',NEW.requester_user_id,
     'REQUESTED',json_object('scope_type',NEW.scope_type,'format',NEW.format,'schema_version',NEW.schema_version));
END;

CREATE TRIGGER IF NOT EXISTS trg_data_export_job_audit_status
AFTER UPDATE OF status ON data_export_jobs
WHEN NEW.status<>OLD.status
BEGIN
  INSERT INTO data_export_audit_events
    (id,export_job_id,requester_user_id,tenant_id,actor_type,event_type,metadata_json)
  VALUES
    (lower(hex(randomblob(16))),NEW.id,NEW.requester_user_id,NEW.tenant_id,'SYSTEM',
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

CREATE TRIGGER IF NOT EXISTS trg_data_export_audit_no_update
BEFORE UPDATE ON data_export_audit_events
BEGIN SELECT RAISE(ABORT,'DATA_EXPORT_AUDIT_APPEND_ONLY'); END;
CREATE TRIGGER IF NOT EXISTS trg_data_export_audit_no_delete
BEFORE DELETE ON data_export_audit_events
BEGIN SELECT RAISE(ABORT,'DATA_EXPORT_AUDIT_APPEND_ONLY'); END;
