-- BELYBUZ VTC domain foundation v1.
-- Tenant-owned records only. No legacy missions table is reused.
-- All address/location/registration data must be envelope-encrypted by the API before
-- persistence; this migration intentionally stores ciphertext columns only.
-- Payment provider references only: never store PAN, CVC, or bank credentials here.
-- Additive, replay-safe migration. Preview only until separately approved.

-- Operator and central-reservation compliance are distinct legal roles.
-- The platform must not assume a driver's card alone authorizes the operator or the booking intermediary.
CREATE TABLE IF NOT EXISTS vtc_operator_compliance (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL UNIQUE,
  legal_entity_name TEXT NOT NULL,
  revtc_registration_ciphertext TEXT NOT NULL,
  revtc_registration_lookup_hash TEXT NOT NULL,
  revtc_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (revtc_status IN ('PENDING','ACTIVE','SUSPENDED','EXPIRED')),
  revtc_verified_at TEXT,
  revtc_valid_until TEXT,
  professional_liability_policy_ref_ciphertext TEXT NOT NULL,
  professional_liability_expires_at TEXT NOT NULL,
  last_registry_check_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS vtc_platform_compliance (
  id TEXT PRIMARY KEY NOT NULL,
  platform_key TEXT NOT NULL UNIQUE,
  legal_entity_name TEXT NOT NULL,
  central_reservation_declaration_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (central_reservation_declaration_status IN ('PENDING','ACTIVE','SUSPENDED','EXPIRED')),
  declaration_submitted_at TEXT,
  annual_renewal_due_at TEXT,
  professional_liability_policy_ref_ciphertext TEXT NOT NULL,
  professional_liability_expires_at TEXT NOT NULL,
  reviewed_at TEXT,
  reviewed_by_user_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (reviewed_by_user_id) REFERENCES users(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS vtc_operator_vigilance_checks (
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
    REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT,
  UNIQUE (organization_id, check_type)
);

CREATE TABLE IF NOT EXISTS vtc_driver_profiles (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  onboarding_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (onboarding_status IN ('PENDING','UNDER_REVIEW','APPROVED','REJECTED','SUSPENDED')),
  driver_category TEXT NOT NULL DEFAULT 'VTC'
    CHECK (driver_category IN ('VTC','TAXI','MOTO','OTHER')),
  professional_license_number_ciphertext TEXT,
  professional_license_country TEXT NOT NULL DEFAULT 'FR',
  professional_license_expires_at TEXT,
  professional_card_verified_at TEXT,
  professional_card_verification_reference_hash TEXT,
  identity_verified_at TEXT,
  approved_at TEXT,
  approved_by_user_id TEXT,
  rejection_reason_code TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, user_id) REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT,
  FOREIGN KEY (approved_by_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, approved_by_user_id) REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT,
  UNIQUE (organization_id, user_id),
  UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS vtc_vehicles (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  driver_profile_id TEXT NOT NULL,
  registration_number_ciphertext TEXT NOT NULL,
  registration_lookup_hash TEXT NOT NULL,
  make TEXT NOT NULL CHECK (length(trim(make)) BETWEEN 1 AND 80),
  model TEXT NOT NULL CHECK (length(trim(model)) BETWEEN 1 AND 80),
  vehicle_category TEXT NOT NULL DEFAULT 'STANDARD'
    CHECK (vehicle_category IN ('STANDARD','COMFORT','VAN','WHEELCHAIR_ACCESSIBLE','ELECTRIC')),
  passenger_capacity INTEGER NOT NULL CHECK (passenger_capacity BETWEEN 1 AND 8),
  insurance_expires_at TEXT NOT NULL,
  inspection_expires_at TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','APPROVED','REJECTED','SUSPENDED','RETIRED')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, driver_profile_id)
    REFERENCES vtc_driver_profiles(organization_id, id) ON DELETE RESTRICT,
  UNIQUE (organization_id, registration_lookup_hash),
  UNIQUE (organization_id, id),
  UNIQUE (organization_id, driver_profile_id, id)
);

CREATE TABLE IF NOT EXISTS vtc_driver_documents (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  driver_profile_id TEXT NOT NULL,
  vehicle_id TEXT,
  document_type TEXT NOT NULL
    CHECK (document_type IN ('IDENTITY','DRIVER_LICENSE','PROFESSIONAL_CARD','INSURANCE','VEHICLE_REGISTRATION','TECHNICAL_INSPECTION','OTHER')),
  private_object_key TEXT NOT NULL,
  content_sha256 TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','VERIFIED','REJECTED','EXPIRED')),
  expires_at TEXT,
  reviewed_by_user_id TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, driver_profile_id)
    REFERENCES vtc_driver_profiles(organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, vehicle_id)
    REFERENCES vtc_vehicles(organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (reviewed_by_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, reviewed_by_user_id) REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT,
  UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS vtc_service_zones (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  zone_name TEXT NOT NULL,
  country_code TEXT NOT NULL DEFAULT 'FR' CHECK (country_code GLOB '[A-Z][A-Z]'),
  postal_codes_json TEXT NOT NULL DEFAULT '[]',
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS vtc_quotes (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  customer_user_id TEXT NOT NULL,
  pickup_location_ciphertext TEXT NOT NULL,
  dropoff_location_ciphertext TEXT NOT NULL,
  pickup_label_ciphertext TEXT,
  dropoff_label_ciphertext TEXT,
  route_distance_meters INTEGER NOT NULL CHECK (route_distance_meters > 0),
  estimated_duration_seconds INTEGER NOT NULL CHECK (estimated_duration_seconds > 0),
  currency TEXT NOT NULL DEFAULT 'EUR' CHECK (currency = 'EUR'),
  estimated_fare_minor INTEGER NOT NULL CHECK (estimated_fare_minor >= 0),
  pricing_version TEXT NOT NULL,
  quote_status TEXT NOT NULL DEFAULT 'OFFERED'
    CHECK (quote_status IN ('OFFERED','ACCEPTED','EXPIRED','WITHDRAWN')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  FOREIGN KEY (customer_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, customer_user_id) REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT,
  UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS vtc_bookings (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  quote_id TEXT NOT NULL,
  customer_user_id TEXT NOT NULL,
  driver_profile_id TEXT,
  vehicle_id TEXT,
  booking_status TEXT NOT NULL DEFAULT 'REQUESTED'
    CHECK (booking_status IN ('REQUESTED','ACCEPTED','DRIVER_ARRIVING','IN_PROGRESS','COMPLETED','CANCELLED','DISPUTED')),
  currency TEXT NOT NULL DEFAULT 'EUR' CHECK (currency = 'EUR'),
  agreed_fare_minor INTEGER NOT NULL CHECK (agreed_fare_minor >= 0),
  cancellation_reason_code TEXT,
  cancelled_by_user_id TEXT,
  scheduled_pickup_at TEXT,
  accepted_at TEXT,
  started_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, quote_id) REFERENCES vtc_quotes(organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (customer_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, customer_user_id) REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, driver_profile_id) REFERENCES vtc_driver_profiles(organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, vehicle_id) REFERENCES vtc_vehicles(organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, driver_profile_id, vehicle_id) REFERENCES vtc_vehicles(organization_id, driver_profile_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (cancelled_by_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, cancelled_by_user_id) REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT,
  UNIQUE (organization_id, id),
  UNIQUE (organization_id, quote_id)
);

CREATE TABLE IF NOT EXISTS vtc_booking_idempotency (
  organization_id TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  booking_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (organization_id, actor_user_id, idempotency_key),
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, actor_user_id)
    REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, booking_id) REFERENCES vtc_bookings(organization_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS vtc_booking_events (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  booking_id TEXT NOT NULL,
  actor_user_id TEXT,
  event_type TEXT NOT NULL,
  safe_details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, booking_id) REFERENCES vtc_bookings(organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, actor_user_id) REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS vtc_payment_intents (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  booking_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('STRIPE')),
  provider_intent_reference TEXT,
  payment_status TEXT NOT NULL DEFAULT 'CREATED'
    CHECK (payment_status IN ('CREATED','REQUIRES_ACTION','AUTHORIZED','CAPTURED','FAILED','CANCELLED','REFUND_PENDING','REFUNDED')),
  currency TEXT NOT NULL DEFAULT 'EUR' CHECK (currency = 'EUR'),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, booking_id) REFERENCES vtc_bookings(organization_id, id) ON DELETE RESTRICT,
  UNIQUE (organization_id, id),
  UNIQUE (provider, provider_intent_reference)
);

CREATE TABLE IF NOT EXISTS vtc_incidents (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  booking_id TEXT NOT NULL,
  opened_by_user_id TEXT NOT NULL,
  incident_type TEXT NOT NULL
    CHECK (incident_type IN ('SAFETY','SERVICE_QUALITY','PAYMENT','CANCELLATION','LOST_PROPERTY','OTHER')),
  severity TEXT NOT NULL DEFAULT 'NORMAL' CHECK (severity IN ('LOW','NORMAL','HIGH','CRITICAL')),
  incident_status TEXT NOT NULL DEFAULT 'OPEN' CHECK (incident_status IN ('OPEN','UNDER_REVIEW','RESOLVED','CLOSED')),
  description_ciphertext TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, booking_id) REFERENCES vtc_bookings(organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (opened_by_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, opened_by_user_id) REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS vtc_reviews (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  booking_id TEXT NOT NULL,
  author_user_id TEXT NOT NULL,
  target_user_id TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment_ciphertext TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, booking_id) REFERENCES vtc_bookings(organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (author_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  FOREIGN KEY (target_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, author_user_id) REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, target_user_id) REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT,
  UNIQUE (organization_id, booking_id, author_user_id)
);

CREATE INDEX IF NOT EXISTS idx_vtc_operator_revtc_status
  ON vtc_operator_compliance(revtc_status, revtc_valid_until);
CREATE INDEX IF NOT EXISTS idx_vtc_vigilance_org_type_outcome
  ON vtc_operator_vigilance_checks(organization_id, check_type, outcome, expires_at);
CREATE INDEX IF NOT EXISTS idx_vtc_driver_org_status
  ON vtc_driver_profiles(organization_id, onboarding_status, user_id);
CREATE INDEX IF NOT EXISTS idx_vtc_vehicle_org_driver_status
  ON vtc_vehicles(organization_id, driver_profile_id, status);
CREATE INDEX IF NOT EXISTS idx_vtc_documents_org_driver_status
  ON vtc_driver_documents(organization_id, driver_profile_id, status, expires_at);
CREATE INDEX IF NOT EXISTS idx_vtc_quotes_org_customer_expiry
  ON vtc_quotes(organization_id, customer_user_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_vtc_bookings_org_status_created
  ON vtc_bookings(organization_id, booking_status, created_at);
CREATE INDEX IF NOT EXISTS idx_vtc_bookings_org_driver_status
  ON vtc_bookings(organization_id, driver_profile_id, booking_status, scheduled_pickup_at);
CREATE INDEX IF NOT EXISTS idx_vtc_booking_events_org_booking_date
  ON vtc_booking_events(organization_id, booking_id, created_at);
CREATE INDEX IF NOT EXISTS idx_vtc_payment_org_booking_status
  ON vtc_payment_intents(organization_id, booking_id, payment_status);
CREATE INDEX IF NOT EXISTS idx_vtc_incidents_org_status
  ON vtc_incidents(organization_id, incident_status, severity, created_at);

-- Database-level state-machine guards. API authorization remains mandatory;
-- these triggers are defense-in-depth against invalid or out-of-order transitions.
CREATE TRIGGER IF NOT EXISTS trg_vtc_driver_status_transition
BEFORE UPDATE OF onboarding_status ON vtc_driver_profiles
WHEN OLD.onboarding_status <> NEW.onboarding_status
 AND NOT (
   (OLD.onboarding_status='PENDING' AND NEW.onboarding_status IN ('UNDER_REVIEW','REJECTED')) OR
   (OLD.onboarding_status='UNDER_REVIEW' AND NEW.onboarding_status IN ('APPROVED','REJECTED')) OR
   (OLD.onboarding_status='APPROVED' AND NEW.onboarding_status='SUSPENDED') OR
   (OLD.onboarding_status='SUSPENDED' AND NEW.onboarding_status='APPROVED')
 )
BEGIN SELECT RAISE(ABORT, 'VTC_INVALID_DRIVER_STATUS_TRANSITION'); END;

CREATE TRIGGER IF NOT EXISTS trg_vtc_vehicle_status_transition
BEFORE UPDATE OF status ON vtc_vehicles
WHEN OLD.status <> NEW.status
 AND NOT (
   (OLD.status='PENDING' AND NEW.status IN ('APPROVED','REJECTED')) OR
   (OLD.status='APPROVED' AND NEW.status IN ('SUSPENDED','RETIRED')) OR
   (OLD.status='SUSPENDED' AND NEW.status IN ('APPROVED','RETIRED'))
 )
BEGIN SELECT RAISE(ABORT, 'VTC_INVALID_VEHICLE_STATUS_TRANSITION'); END;

CREATE TRIGGER IF NOT EXISTS trg_vtc_quote_status_transition
BEFORE UPDATE OF quote_status ON vtc_quotes
WHEN OLD.quote_status <> NEW.quote_status
 AND NOT (OLD.quote_status='OFFERED' AND NEW.quote_status IN ('ACCEPTED','EXPIRED','WITHDRAWN'))
BEGIN SELECT RAISE(ABORT, 'VTC_INVALID_QUOTE_STATUS_TRANSITION'); END;

CREATE TRIGGER IF NOT EXISTS trg_vtc_booking_status_transition
BEFORE UPDATE OF booking_status ON vtc_bookings
WHEN OLD.booking_status <> NEW.booking_status
 AND NOT (
   (OLD.booking_status='REQUESTED' AND NEW.booking_status IN ('ACCEPTED','CANCELLED')) OR
   (OLD.booking_status='ACCEPTED' AND NEW.booking_status IN ('DRIVER_ARRIVING','CANCELLED')) OR
   (OLD.booking_status='DRIVER_ARRIVING' AND NEW.booking_status IN ('IN_PROGRESS','CANCELLED')) OR
   (OLD.booking_status='IN_PROGRESS' AND NEW.booking_status IN ('COMPLETED','DISPUTED')) OR
   (OLD.booking_status='COMPLETED' AND NEW.booking_status='DISPUTED')
 )
BEGIN SELECT RAISE(ABORT, 'VTC_INVALID_BOOKING_STATUS_TRANSITION'); END;

CREATE TRIGGER IF NOT EXISTS trg_vtc_payment_status_transition
BEFORE UPDATE OF payment_status ON vtc_payment_intents
WHEN OLD.payment_status <> NEW.payment_status
 AND NOT (
   (OLD.payment_status='CREATED' AND NEW.payment_status IN ('REQUIRES_ACTION','AUTHORIZED','FAILED','CANCELLED')) OR
   (OLD.payment_status='REQUIRES_ACTION' AND NEW.payment_status IN ('AUTHORIZED','FAILED','CANCELLED')) OR
   (OLD.payment_status='AUTHORIZED' AND NEW.payment_status IN ('CAPTURED','FAILED','CANCELLED')) OR
   (OLD.payment_status='CAPTURED' AND NEW.payment_status='REFUND_PENDING') OR
   (OLD.payment_status='REFUND_PENDING' AND NEW.payment_status IN ('REFUNDED','FAILED'))
 )
BEGIN SELECT RAISE(ABORT, 'VTC_INVALID_PAYMENT_STATUS_TRANSITION'); END;

CREATE TRIGGER IF NOT EXISTS trg_vtc_incident_status_transition
BEFORE UPDATE OF incident_status ON vtc_incidents
WHEN OLD.incident_status <> NEW.incident_status
 AND NOT (
   (OLD.incident_status='OPEN' AND NEW.incident_status IN ('UNDER_REVIEW','RESOLVED')) OR
   (OLD.incident_status='UNDER_REVIEW' AND NEW.incident_status IN ('RESOLVED','CLOSED')) OR
   (OLD.incident_status='RESOLVED' AND NEW.incident_status='CLOSED')
 )
BEGIN SELECT RAISE(ABORT, 'VTC_INVALID_INCIDENT_STATUS_TRANSITION'); END;

CREATE TRIGGER IF NOT EXISTS trg_vtc_booking_events_no_update
BEFORE UPDATE ON vtc_booking_events
BEGIN SELECT RAISE(ABORT, 'VTC_BOOKING_EVENTS_APPEND_ONLY'); END;

CREATE TRIGGER IF NOT EXISTS trg_vtc_booking_events_no_delete
BEFORE DELETE ON vtc_booking_events
BEGIN SELECT RAISE(ABORT, 'VTC_BOOKING_EVENTS_APPEND_ONLY'); END;

CREATE TRIGGER IF NOT EXISTS trg_vtc_reviews_no_update
BEFORE UPDATE ON vtc_reviews
BEGIN SELECT RAISE(ABORT, 'VTC_REVIEWS_IMMUTABLE'); END;

CREATE TRIGGER IF NOT EXISTS trg_vtc_reviews_no_delete
BEFORE DELETE ON vtc_reviews
BEGIN SELECT RAISE(ABORT, 'VTC_REVIEWS_IMMUTABLE'); END;

CREATE TRIGGER IF NOT EXISTS trg_vtc_booking_assignment_requirements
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
      AND (
        SELECT COUNT(*) FROM vtc_operator_vigilance_checks vc
         WHERE vc.organization_id=d.organization_id
           AND vc.outcome='PASS'
           AND vc.checked_at IS NOT NULL
           AND vc.expires_at IS NOT NULL AND date(vc.expires_at)>=date('now')
           AND vc.check_type IN ('REVTC_REGISTRATION_NOT_LOANED','UNDECLARED_WORK')
      )=2
      AND EXISTS (
        SELECT 1 FROM vtc_operator_vigilance_checks vc
         WHERE vc.organization_id=d.organization_id
           AND vc.check_type='RIGHT_TO_WORK'
           AND vc.outcome IN ('PASS','NOT_APPLICABLE')
           AND vc.checked_at IS NOT NULL
           AND vc.expires_at IS NOT NULL AND date(vc.expires_at)>=date('now')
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

CREATE TRIGGER IF NOT EXISTS trg_vtc_quote_snapshot_immutable
BEFORE UPDATE OF organization_id, customer_user_id, pickup_location_ciphertext,
  dropoff_location_ciphertext, pickup_label_ciphertext, dropoff_label_ciphertext,
  route_distance_meters, estimated_duration_seconds, currency, estimated_fare_minor,
  pricing_version, expires_at ON vtc_quotes
WHEN OLD.organization_id IS NOT NEW.organization_id
  OR OLD.customer_user_id IS NOT NEW.customer_user_id
  OR OLD.pickup_location_ciphertext IS NOT NEW.pickup_location_ciphertext
  OR OLD.dropoff_location_ciphertext IS NOT NEW.dropoff_location_ciphertext
  OR OLD.pickup_label_ciphertext IS NOT NEW.pickup_label_ciphertext
  OR OLD.dropoff_label_ciphertext IS NOT NEW.dropoff_label_ciphertext
  OR OLD.route_distance_meters IS NOT NEW.route_distance_meters
  OR OLD.estimated_duration_seconds IS NOT NEW.estimated_duration_seconds
  OR OLD.currency IS NOT NEW.currency
  OR OLD.estimated_fare_minor IS NOT NEW.estimated_fare_minor
  OR OLD.pricing_version IS NOT NEW.pricing_version
  OR OLD.expires_at IS NOT NEW.expires_at
BEGIN SELECT RAISE(ABORT, 'VTC_QUOTE_SNAPSHOT_IMMUTABLE'); END;

CREATE TRIGGER IF NOT EXISTS trg_vtc_booking_fare_matches_quote
BEFORE INSERT ON vtc_bookings
WHEN NOT EXISTS (
  SELECT 1 FROM vtc_quotes q
   WHERE q.organization_id=NEW.organization_id
     AND q.id=NEW.quote_id
     AND q.customer_user_id=NEW.customer_user_id
     AND q.currency=NEW.currency
     AND q.estimated_fare_minor=NEW.agreed_fare_minor
     AND q.quote_status='OFFERED'
     AND q.expires_at>CURRENT_TIMESTAMP
)
BEGIN SELECT RAISE(ABORT, 'VTC_QUOTE_NOT_VALID_FOR_BOOKING'); END;

CREATE TRIGGER IF NOT EXISTS trg_vtc_booking_fare_immutable
BEFORE UPDATE OF organization_id, quote_id, customer_user_id, currency, agreed_fare_minor ON vtc_bookings
WHEN OLD.organization_id IS NOT NEW.organization_id
  OR OLD.quote_id IS NOT NEW.quote_id
  OR OLD.customer_user_id IS NOT NEW.customer_user_id
  OR OLD.currency IS NOT NEW.currency
  OR OLD.agreed_fare_minor IS NOT NEW.agreed_fare_minor
BEGIN SELECT RAISE(ABORT, 'VTC_BOOKING_FARE_IMMUTABLE'); END;

CREATE TRIGGER IF NOT EXISTS trg_vtc_payment_amount_matches_booking
BEFORE INSERT ON vtc_payment_intents
WHEN NOT EXISTS (
  SELECT 1 FROM vtc_bookings b
   WHERE b.organization_id=NEW.organization_id
     AND b.id=NEW.booking_id
     AND b.currency=NEW.currency
     AND b.agreed_fare_minor=NEW.amount_minor
     AND b.booking_status='COMPLETED'
)
BEGIN SELECT RAISE(ABORT, 'VTC_PAYMENT_NOT_VALID_FOR_COMPLETED_BOOKING'); END;

CREATE TRIGGER IF NOT EXISTS trg_vtc_payment_amount_immutable
BEFORE UPDATE OF organization_id, booking_id, provider, currency, amount_minor ON vtc_payment_intents
WHEN OLD.organization_id IS NOT NEW.organization_id
  OR OLD.booking_id IS NOT NEW.booking_id
  OR OLD.provider IS NOT NEW.provider
  OR OLD.currency IS NOT NEW.currency
  OR OLD.amount_minor IS NOT NEW.amount_minor
BEGIN SELECT RAISE(ABORT, 'VTC_PAYMENT_AMOUNT_IMMUTABLE'); END;
