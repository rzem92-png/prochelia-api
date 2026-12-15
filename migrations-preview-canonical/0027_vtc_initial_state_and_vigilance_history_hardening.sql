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

-- Rebuild the assignment eligibility guard for append-only vigilance history.
-- A raw COUNT(*)=2 is unsafe after allowing renewals: two PASS rows for one
-- check type could satisfy the count while the other required check is absent.
-- Always evaluate the newest record per required check type, so a newer FAIL or
-- expired renewal revokes eligibility instead of leaving an older PASS effective.
DROP TRIGGER IF EXISTS trg_vtc_booking_assignment_requirements;

CREATE TRIGGER trg_vtc_booking_assignment_requirements
BEFORE UPDATE OF booking_status ON vtc_bookings
WHEN NEW.booking_status='ACCEPTED'
 AND OLD.booking_status<>'ACCEPTED'
 AND NOT EXISTS (
   SELECT 1
     FROM vtc_driver_profiles d
     JOIN vtc_vehicles v
       ON v.organization_id=d.organization_id
      AND v.driver_profile_id=d.id
    WHERE d.organization_id=NEW.organization_id
      AND d.id=NEW.driver_profile_id
      AND v.id=NEW.vehicle_id
      AND d.onboarding_status='APPROVED'
      AND d.identity_verified_at IS NOT NULL
      AND d.professional_card_verified_at IS NOT NULL
      AND d.professional_license_expires_at IS NOT NULL
      AND date(d.professional_license_expires_at)>=date('now')
      AND EXISTS (
        SELECT 1 FROM vtc_driver_documents dd
         WHERE dd.organization_id=d.organization_id AND dd.driver_profile_id=d.id
           AND dd.document_type='PROFESSIONAL_CARD' AND dd.status='VERIFIED'
           AND (dd.expires_at IS NULL OR date(dd.expires_at)>=date('now'))
      )
      AND EXISTS (
        SELECT 1 FROM vtc_operator_compliance oc
         WHERE oc.organization_id=d.organization_id AND oc.revtc_status='ACTIVE'
           AND oc.revtc_verified_at IS NOT NULL
           AND oc.revtc_valid_until IS NOT NULL AND date(oc.revtc_valid_until)>=date('now')
           AND date(oc.professional_liability_expires_at)>=date('now')
      )
      AND EXISTS (
        SELECT 1 FROM vtc_platform_compliance pc
         WHERE pc.central_reservation_declaration_status='ACTIVE'
           AND pc.declaration_submitted_at IS NOT NULL
           AND pc.annual_renewal_due_at IS NOT NULL AND date(pc.annual_renewal_due_at)>=date('now')
           AND date(pc.professional_liability_expires_at)>=date('now')
      )
      AND EXISTS (
        SELECT 1 FROM vtc_operator_vigilance_checks vc
         WHERE vc.organization_id=d.organization_id
           AND vc.check_type='REVTC_REGISTRATION_NOT_LOANED'
           AND vc.outcome='PASS'
           AND vc.checked_at IS NOT NULL
           AND vc.expires_at IS NOT NULL AND date(vc.expires_at)>=date('now')
           AND NOT EXISTS (
             SELECT 1 FROM vtc_operator_vigilance_checks newer
              WHERE newer.organization_id=vc.organization_id
                AND newer.check_type=vc.check_type
                AND (
                  COALESCE(newer.checked_at,newer.created_at)>COALESCE(vc.checked_at,vc.created_at)
                  OR (COALESCE(newer.checked_at,newer.created_at)=COALESCE(vc.checked_at,vc.created_at)
                      AND (newer.created_at>vc.created_at OR
                           (newer.created_at=vc.created_at AND newer.id>vc.id)))
                )
           )
      )
      AND EXISTS (
        SELECT 1 FROM vtc_operator_vigilance_checks vc
         WHERE vc.organization_id=d.organization_id
           AND vc.check_type='UNDECLARED_WORK'
           AND vc.outcome='PASS'
           AND vc.checked_at IS NOT NULL
           AND vc.expires_at IS NOT NULL AND date(vc.expires_at)>=date('now')
           AND NOT EXISTS (
             SELECT 1 FROM vtc_operator_vigilance_checks newer
              WHERE newer.organization_id=vc.organization_id
                AND newer.check_type=vc.check_type
                AND (
                  COALESCE(newer.checked_at,newer.created_at)>COALESCE(vc.checked_at,vc.created_at)
                  OR (COALESCE(newer.checked_at,newer.created_at)=COALESCE(vc.checked_at,vc.created_at)
                      AND (newer.created_at>vc.created_at OR
                           (newer.created_at=vc.created_at AND newer.id>vc.id)))
                )
           )
      )
      AND EXISTS (
        SELECT 1 FROM vtc_operator_vigilance_checks vc
         WHERE vc.organization_id=d.organization_id
           AND vc.check_type='RIGHT_TO_WORK'
           AND vc.outcome IN ('PASS','NOT_APPLICABLE')
           AND vc.checked_at IS NOT NULL
           AND vc.expires_at IS NOT NULL AND date(vc.expires_at)>=date('now')
           AND NOT EXISTS (
             SELECT 1 FROM vtc_operator_vigilance_checks newer
              WHERE newer.organization_id=vc.organization_id
                AND newer.check_type=vc.check_type
                AND (
                  COALESCE(newer.checked_at,newer.created_at)>COALESCE(vc.checked_at,vc.created_at)
                  OR (COALESCE(newer.checked_at,newer.created_at)=COALESCE(vc.checked_at,vc.created_at)
                      AND (newer.created_at>vc.created_at OR
                           (newer.created_at=vc.created_at AND newer.id>vc.id)))
                )
           )
      )
      AND EXISTS (
        SELECT 1 FROM vtc_driver_documents dd
         WHERE dd.organization_id=d.organization_id AND dd.vehicle_id=v.id
           AND dd.document_type='VEHICLE_REGISTRATION' AND dd.status='VERIFIED'
           AND (dd.expires_at IS NULL OR date(dd.expires_at)>=date('now'))
      )
      AND EXISTS (
        SELECT 1 FROM vtc_driver_documents dd
         WHERE dd.organization_id=d.organization_id AND dd.vehicle_id=v.id
           AND dd.document_type='INSURANCE' AND dd.status='VERIFIED'
           AND (dd.expires_at IS NULL OR date(dd.expires_at)>=date('now'))
      )
      AND EXISTS (
        SELECT 1 FROM vtc_driver_documents dd
         WHERE dd.organization_id=d.organization_id AND dd.vehicle_id=v.id
           AND dd.document_type='TECHNICAL_INSPECTION' AND dd.status='VERIFIED'
           AND (dd.expires_at IS NULL OR date(dd.expires_at)>=date('now'))
      )
      AND v.status='APPROVED'
      AND date(v.insurance_expires_at)>=date('now')
      AND v.inspection_expires_at IS NOT NULL
      AND date(v.inspection_expires_at)>=date('now')
 )
BEGIN SELECT RAISE(ABORT, 'VTC_DRIVER_OR_VEHICLE_NOT_ELIGIBLE'); END;
