-- Explicit client consent history for optional intervention photos/evidence.
-- Grant and revocation actions are append-only and never overwrite prior consent.
CREATE TABLE IF NOT EXISTS home_service_visit_evidence_consents (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  visit_id TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('GRANTED','REVOKED')),
  scope TEXT NOT NULL DEFAULT 'VISUAL_EVIDENCE'
    CHECK (scope IN ('VISUAL_EVIDENCE')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id, request_id)
    REFERENCES home_service_requests(organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, visit_id)
    REFERENCES home_service_visits(organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, actor_user_id)
    REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_home_service_visit_evidence_consent_latest
  ON home_service_visit_evidence_consents(organization_id, visit_id, scope, created_at, id);

CREATE TRIGGER IF NOT EXISTS trg_home_service_visit_evidence_consent_client
BEFORE INSERT ON home_service_visit_evidence_consents
WHEN NOT EXISTS (
  SELECT 1 FROM home_service_visits v
  JOIN home_service_requests r
    ON r.organization_id=v.organization_id AND r.id=v.request_id
  JOIN organization_memberships m
    ON m.organization_id=r.organization_id AND m.user_id=NEW.actor_user_id
  WHERE v.organization_id=NEW.organization_id AND v.id=NEW.visit_id
    AND v.request_id=NEW.request_id AND r.client_user_id=NEW.actor_user_id
    AND m.status='ACTIVE' AND m.role IN ('CLIENT','MEMBER','OWNER','ADMIN','MANAGER','ENTREPRISE')
)
BEGIN
  SELECT RAISE(ABORT, 'HOME_SERVICE_EVIDENCE_CONSENT_CLIENT_REQUIRED');
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_visit_evidence_consent_no_update
BEFORE UPDATE ON home_service_visit_evidence_consents
BEGIN
  SELECT RAISE(ABORT, 'HOME_SERVICE_EVIDENCE_CONSENT_APPEND_ONLY');
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_visit_evidence_consent_no_delete
BEFORE DELETE ON home_service_visit_evidence_consents
BEGIN
  SELECT RAISE(ABORT, 'HOME_SERVICE_EVIDENCE_CONSENT_APPEND_ONLY');
END;

ALTER TABLE home_service_evidence ADD COLUMN content_type TEXT NOT NULL DEFAULT 'application/octet-stream';
ALTER TABLE home_service_evidence ADD COLUMN byte_size INTEGER NOT NULL DEFAULT 0 CHECK (byte_size >= 0);
ALTER TABLE home_service_evidence ADD COLUMN sha256 TEXT;
