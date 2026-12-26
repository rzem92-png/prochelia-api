-- BELYBUZ HOME SERVICES — bounded, recoverable scanner leases.
-- A crashed/slow scan must not permanently strand an object in SCANNING, and concurrent
-- callers must not run duplicate scans for the same quarantined object.

ALTER TABLE home_service_evidence_objects
  ADD COLUMN scan_lease_token_hash TEXT
  CHECK (scan_lease_token_hash IS NULL OR (
    length(scan_lease_token_hash)=43 AND scan_lease_token_hash NOT GLOB '*[^A-Za-z0-9_-]*'
  ));

ALTER TABLE home_service_evidence_objects
  ADD COLUMN scan_lease_expires_at TEXT;

ALTER TABLE home_service_evidence_objects
  ADD COLUMN scan_attempt_count INTEGER NOT NULL DEFAULT 0
  CHECK (scan_attempt_count BETWEEN 0 AND 10);

CREATE INDEX IF NOT EXISTS idx_home_service_evidence_scan_lease
  ON home_service_evidence_objects(organization_id,status,scan_lease_expires_at);

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_scan_lease_guard
BEFORE UPDATE OF scan_lease_token_hash,scan_lease_expires_at,scan_attempt_count ON home_service_evidence_objects
WHEN
  (NEW.status<>'SCANNING' AND (NEW.scan_lease_token_hash IS NOT NULL OR NEW.scan_lease_expires_at IS NOT NULL))
  OR ((NEW.scan_lease_token_hash IS NULL)<>(NEW.scan_lease_expires_at IS NULL))
  OR (NEW.scan_lease_token_hash IS NOT NULL AND (
    length(NEW.scan_lease_token_hash)<>43
    OR NEW.scan_lease_token_hash GLOB '*[^A-Za-z0-9_-]*'
    OR julianday(NEW.scan_lease_expires_at) IS NULL
    OR julianday(NEW.scan_lease_expires_at)<=julianday('now')
    OR julianday(NEW.scan_lease_expires_at)>julianday('now','+10 minutes')
  ))
  OR NEW.scan_attempt_count<OLD.scan_attempt_count
  OR NEW.scan_attempt_count>10
BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_EVIDENCE_SCAN_LEASE_INVALID'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_scan_lease_owner
BEFORE UPDATE OF scan_lease_token_hash,scan_lease_expires_at,scan_attempt_count ON home_service_evidence_objects
WHEN
  (NEW.scan_lease_token_hash IS NOT OLD.scan_lease_token_hash
    AND NEW.scan_lease_token_hash IS NOT NULL
    AND OLD.scan_lease_token_hash IS NOT NULL
    AND julianday(OLD.scan_lease_expires_at)>julianday('now'))
  OR (NEW.scan_lease_token_hash IS NOT OLD.scan_lease_token_hash
    AND NEW.scan_lease_token_hash IS NOT NULL
    AND NEW.scan_attempt_count<>OLD.scan_attempt_count+1)
  OR (NEW.scan_lease_token_hash IS OLD.scan_lease_token_hash
    AND NEW.scan_attempt_count<>OLD.scan_attempt_count)
BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_EVIDENCE_SCAN_LEASE_OWNED_OR_ATTEMPT_INVALID'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_scan_lease_audit
AFTER UPDATE OF scan_lease_token_hash,scan_lease_expires_at,scan_attempt_count ON home_service_evidence_objects
-- The first claim also changes status to SCANNING and is audited by migration 0028.
-- This trigger records retry claims only, avoiding duplicate SCAN_STARTED events.
WHEN NEW.scan_attempt_count>OLD.scan_attempt_count AND OLD.scan_attempt_count>0
BEGIN
  INSERT INTO home_service_evidence_audit_events
    (id,organization_id,intent_id,object_id,actor_type,event_type,metadata_json)
  VALUES (
    lower(hex(randomblob(16))),NEW.organization_id,NEW.intent_id,NEW.id,'SYSTEM','SCAN_STARTED',
    json_object('attempt',NEW.scan_attempt_count,'lease_expires_at',NEW.scan_lease_expires_at)
  );
END;
