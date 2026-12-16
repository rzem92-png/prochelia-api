-- BELYBUZ HOME SERVICES — provider availability and conflict-safe slot reservations.
-- Additive to 0024. This migration does not expose a booking/payment executor.

CREATE TABLE IF NOT EXISTS home_service_availability_slots (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  provider_user_id TEXT NOT NULL,
  service_code TEXT NOT NULL DEFAULT '*',
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN','HELD','BOOKED','CANCELLED')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id, id),
  UNIQUE (organization_id, provider_user_id, idempotency_key),
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, provider_user_id)
    REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT,
  CHECK (
    julianday(starts_at) IS NOT NULL AND julianday(ends_at) IS NOT NULL
    AND julianday(ends_at) > julianday(starts_at)
  )
);

CREATE INDEX IF NOT EXISTS idx_home_service_availability_lookup
  ON home_service_availability_slots(organization_id, provider_user_id, status, starts_at, ends_at);

CREATE TRIGGER IF NOT EXISTS trg_home_service_availability_active_provider
BEFORE INSERT ON home_service_availability_slots
WHEN NOT EXISTS (
  SELECT 1 FROM organization_memberships m
   WHERE m.organization_id=NEW.organization_id AND m.user_id=NEW.provider_user_id
     AND m.status='ACTIVE' AND m.role='INTERVENANT'
)
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_AVAILABILITY_ACTIVE_PROVIDER_REQUIRED'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_availability_initial_state
BEFORE INSERT ON home_service_availability_slots
WHEN NEW.status <> 'OPEN'
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_AVAILABILITY_MUST_START_OPEN'); END;

-- Availability windows for one provider cannot overlap unless an old window
-- has been explicitly cancelled. The check is tenant-bound.
CREATE TRIGGER IF NOT EXISTS trg_home_service_availability_no_overlap_insert
BEFORE INSERT ON home_service_availability_slots
WHEN EXISTS (
  SELECT 1 FROM home_service_availability_slots s
   WHERE s.organization_id=NEW.organization_id
     AND s.provider_user_id=NEW.provider_user_id
     AND s.status <> 'CANCELLED'
     AND julianday(NEW.starts_at) < julianday(s.ends_at)
     AND julianday(NEW.ends_at) > julianday(s.starts_at)
)
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_AVAILABILITY_OVERLAP'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_availability_no_overlap_update
BEFORE UPDATE OF starts_at, ends_at, provider_user_id, status ON home_service_availability_slots
WHEN NEW.status <> 'CANCELLED' AND EXISTS (
  SELECT 1 FROM home_service_availability_slots s
   WHERE s.organization_id=NEW.organization_id AND s.provider_user_id=NEW.provider_user_id
     AND s.id <> NEW.id AND s.status <> 'CANCELLED'
     AND julianday(NEW.starts_at) < julianday(s.ends_at)
     AND julianday(NEW.ends_at) > julianday(s.starts_at)
)
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_AVAILABILITY_OVERLAP'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_availability_terminal
BEFORE UPDATE OF status ON home_service_availability_slots
WHEN OLD.status IN ('BOOKED','CANCELLED') AND NEW.status <> OLD.status
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_AVAILABILITY_TERMINAL_STATE'); END;

ALTER TABLE home_service_assignments ADD COLUMN availability_slot_id TEXT;
ALTER TABLE home_service_assignments ADD COLUMN proposed_by_user_id TEXT;
ALTER TABLE home_service_assignments ADD COLUMN responded_at TEXT;
ALTER TABLE home_service_assignments ADD COLUMN responded_by_user_id TEXT;
ALTER TABLE home_service_assignments ADD COLUMN idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_home_service_assignment_idempotency
  ON home_service_assignments(organization_id, request_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_home_service_one_active_assignment
  ON home_service_assignments(organization_id, request_id)
  WHERE status IN ('PROPOSED','ACCEPTED');

CREATE UNIQUE INDEX IF NOT EXISTS idx_home_service_slot_one_active_assignment
  ON home_service_assignments(organization_id, availability_slot_id)
  WHERE availability_slot_id IS NOT NULL AND status IN ('PROPOSED','ACCEPTED');

CREATE TRIGGER IF NOT EXISTS trg_home_service_assignment_proposal_guard
BEFORE INSERT ON home_service_assignments
WHEN NEW.proposed_by_user_id IS NULL
 OR NEW.idempotency_key IS NULL OR length(trim(NEW.idempotency_key)) < 8
 OR NEW.availability_slot_id IS NULL
 OR NOT EXISTS (
   SELECT 1 FROM organization_memberships m
    WHERE m.organization_id=NEW.organization_id AND m.user_id=NEW.proposed_by_user_id
      AND m.status='ACTIVE' AND m.role IN ('OWNER','ADMIN','MANAGER')
 )
 OR NOT EXISTS (
   SELECT 1 FROM home_service_requests r JOIN home_service_quotes q
     ON q.organization_id=r.organization_id AND q.request_id=r.id
    WHERE r.organization_id=NEW.organization_id AND r.id=NEW.request_id
      AND r.status='ACCEPTED' AND r.safety_review_status='CLEARED'
      AND q.id=NEW.quote_id AND q.status='ACCEPTED'
 )
 OR NOT EXISTS (
   SELECT 1 FROM home_service_availability_slots s
    WHERE s.organization_id=NEW.organization_id AND s.id=NEW.availability_slot_id
      AND s.provider_user_id=NEW.provider_user_id AND s.status='OPEN'
      AND (s.service_code='*' OR s.service_code=(
        SELECT r.service_code FROM home_service_requests r
         WHERE r.organization_id=NEW.organization_id AND r.id=NEW.request_id
      ))
 )
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_ASSIGNMENT_PROPOSAL_INVALID'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_assignment_slot_hold
AFTER INSERT ON home_service_assignments
BEGIN
  UPDATE home_service_availability_slots
     SET status='HELD', updated_at=CURRENT_TIMESTAMP
   WHERE organization_id=NEW.organization_id AND id=NEW.availability_slot_id AND status='OPEN';
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_assignment_slot_accept
AFTER UPDATE OF status ON home_service_assignments
WHEN NEW.status='ACCEPTED' AND OLD.status='PROPOSED'
BEGIN
  UPDATE home_service_availability_slots
     SET status='BOOKED', updated_at=CURRENT_TIMESTAMP
   WHERE organization_id=NEW.organization_id AND id=NEW.availability_slot_id AND status='HELD';
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_assignment_slot_release
AFTER UPDATE OF status ON home_service_assignments
WHEN NEW.status IN ('DECLINED','CANCELLED','REPLACED') AND OLD.status='PROPOSED'
BEGIN
  UPDATE home_service_availability_slots
     SET status='OPEN', updated_at=CURRENT_TIMESTAMP
   WHERE organization_id=NEW.organization_id AND id=NEW.availability_slot_id AND status='HELD';
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_assignment_no_delete
BEFORE DELETE ON home_service_assignments
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_ASSIGNMENTS_ARE_RETAINED'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_assignment_provider_response
BEFORE UPDATE OF status ON home_service_assignments
WHEN NEW.status IN ('ACCEPTED','DECLINED') AND OLD.status='PROPOSED'
 AND (NEW.responded_at IS NULL OR NEW.responded_by_user_id IS NULL
   OR NEW.responded_by_user_id <> NEW.provider_user_id OR NOT EXISTS (
   SELECT 1 FROM organization_memberships m
    WHERE m.organization_id=NEW.organization_id AND m.user_id=NEW.provider_user_id
      AND m.status='ACTIVE' AND m.role='INTERVENANT'
 ))
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_PROVIDER_RESPONSE_REQUIRED'); END;


-- A provider may cancel an unused OPEN slot, but cannot rewrite a held/booked commitment.
CREATE TRIGGER IF NOT EXISTS trg_home_service_availability_status_transitions
BEFORE UPDATE OF status ON home_service_availability_slots
WHEN NOT (
  (OLD.status='OPEN' AND NEW.status IN ('HELD','CANCELLED')) OR
  (OLD.status='HELD' AND NEW.status IN ('OPEN','BOOKED','CANCELLED')) OR
  (OLD.status IN ('BOOKED','CANCELLED') AND NEW.status=OLD.status)
)
BEGIN SELECT RAISE(ABORT, 'INVALID_HOME_SERVICE_AVAILABILITY_STATUS_TRANSITION'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_availability_commitment_immutable
BEFORE UPDATE OF provider_user_id,service_code,starts_at,ends_at,idempotency_key ON home_service_availability_slots
WHEN OLD.status <> 'OPEN'
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_AVAILABILITY_COMMITMENT_IMMUTABLE'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_availability_no_delete
BEFORE DELETE ON home_service_availability_slots
BEGIN SELECT RAISE(ABORT, 'HOME_SERVICE_AVAILABILITY_HISTORY_RETAINED'); END;
