-- BELYBUZ VTC hardening: enforce safe initial states and preserve vigilance history.
-- Additive and replay-safe. Apply only through the isolated E2E migration workflow.

-- The prior migration created this index on the table being rebuilt. Drop it first:
-- otherwise CREATE INDEX IF NOT EXISTS below would see the legacy index name and
-- skip creating the replacement index on the new table.
DROP INDEX IF EXISTS idx_vtc_vigilance_org_type_outcome;

-- Rebuild vigilance checks without the lifetime (organization_id, check_type) uniqueness.
-- Existing rows are retained; new checks can be recorded for each renewal/revalidation.
ALTER TABLE vtc_operator_vigilance_checks RENAME TO vtc_operator_vigilance_checks_legacy;

CREATE TABLE vtc_operator_vigilance_checks (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  check_type TEXT NOT NULL
    CHECK (check_type IN ('REVTC_REGISTRATION_NOT_LOANED','UNDECLARED_WORK','RIGHT_TO_WORK')),
  outcome TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (outcome IN ('PENDING','PASS','FAIL','NOT_APPLICABLE')),
  evidence_object_key TEXT,
  checked_at TEXT,
  expires_at TEXT,
  reviewed_by_user_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  FOREIGN KEY (reviewed_by_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, reviewed_by_user_id)
    REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT
);

INSERT INTO vtc_operator_vigilance_checks (
  id, organization_id, check_type, outcome, evidence_object_key,
  checked_at, expires_at, reviewed_by_user_id, created_at
)
SELECT
  id, organization_id, check_type, outcome, evidence_object_key,
  checked_at, expires_at, reviewed_by_user_id, created_at
FROM vtc_operator_vigilance_checks_legacy;

DROP TABLE vtc_operator_vigilance_checks_legacy;

CREATE INDEX idx_vtc_vigilance_org_type_outcome
  ON vtc_operator_vigilance_checks(organization_id, check_type, outcome, expires_at);

-- Vigilance evidence is historical: append a new row for each check/renewal.
CREATE TRIGGER IF NOT EXISTS trg_vtc_vigilance_checks_no_update
BEFORE UPDATE ON vtc_operator_vigilance_checks
BEGIN SELECT RAISE(ABORT, 'VTC_VIGILANCE_CHECKS_APPEND_ONLY'); END;

CREATE TRIGGER IF NOT EXISTS trg_vtc_vigilance_checks_no_delete
BEFORE DELETE ON vtc_operator_vigilance_checks
BEGIN SELECT RAISE(ABORT, 'VTC_VIGILANCE_CHECKS_APPEND_ONLY'); END;

-- Never allow callers to insert records directly into privileged workflow states.
CREATE TRIGGER IF NOT EXISTS trg_vtc_driver_initial_state
BEFORE INSERT ON vtc_driver_profiles
WHEN NEW.onboarding_status <> 'PENDING'
BEGIN SELECT RAISE(ABORT, 'VTC_DRIVER_MUST_START_PENDING'); END;

CREATE TRIGGER IF NOT EXISTS trg_vtc_vehicle_initial_state
BEFORE INSERT ON vtc_vehicles
WHEN NEW.status <> 'PENDING'
BEGIN SELECT RAISE(ABORT, 'VTC_VEHICLE_MUST_START_PENDING'); END;

CREATE TRIGGER IF NOT EXISTS trg_vtc_quote_initial_state
BEFORE INSERT ON vtc_quotes
WHEN NEW.quote_status <> 'OFFERED'
BEGIN SELECT RAISE(ABORT, 'VTC_QUOTE_MUST_START_OFFERED'); END;

CREATE TRIGGER IF NOT EXISTS trg_vtc_booking_initial_state
BEFORE INSERT ON vtc_bookings
WHEN NEW.booking_status <> 'REQUESTED'
BEGIN SELECT RAISE(ABORT, 'VTC_BOOKING_MUST_START_REQUESTED'); END;

CREATE TRIGGER IF NOT EXISTS trg_vtc_payment_initial_state
BEFORE INSERT ON vtc_payment_intents
WHEN NEW.payment_status <> 'CREATED'
BEGIN SELECT RAISE(ABORT, 'VTC_PAYMENT_MUST_START_CREATED'); END;

CREATE TRIGGER IF NOT EXISTS trg_vtc_incident_initial_state
BEFORE INSERT ON vtc_incidents
WHEN NEW.incident_status <> 'OPEN'
BEGIN SELECT RAISE(ABORT, 'VTC_INCIDENT_MUST_START_OPEN'); END;
