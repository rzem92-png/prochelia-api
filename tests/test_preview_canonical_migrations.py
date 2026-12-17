import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "migrations-preview-canonical"
EXPECTED = [
    "0000_auth_foundation.sql",
    "0001_core_business_schema.sql",
    "0002_server_pricing.sql",
    "0003_route_address_provenance.sql",
    "0004_atomic_wallet_ledger.sql",
    "0005_security_rate_limits.sql",
    "0006_copilot_schema.sql",
    "0007_trust_passport_schema.sql",
    "0008_commercial_recruitment_schema.sql",
    "0009_finance_workspace_schema.sql",
    "0010_strategic_schema.sql",
    "0011_final_hardening_schema.sql",
    "0012_national_continuity_schema.sql",
    "0013_master_complement_schema.sql",
    "0014_operational_schema.sql",
    "0015_production_security_events.sql",
    "0016_security_identity_schema.sql",
    "0017_document_security_scans.sql",
    "0018_consolidated_business_schema.sql",
    "0019_backup_verifications.sql",
    "0020_auth_login_rate_limits.sql",
    "0021_supra_audit_events.sql",
    "0022_supra_persisted_approvals.sql",
    "0023_organization_tenant_foundation.sql",
    "0024_home_services_tenant_workflow.sql",
    "0025_home_services_availability_slots.sql",
    "0026_home_services_visit_lifecycle.sql",
    "0027_home_services_evidence_consent.sql",
    "0028_home_services_dispute_lifecycle.sql",
    "0029_home_services_request_visit_state_sync.sql",
    "0030_home_services_visit_idempotency.sql",
    "0031_vtc_tenant_domain_foundation.sql",
]

actual = sorted(path.name for path in MIGRATIONS.glob("*.sql"))
assert actual == sorted(EXPECTED), (
    f"Canonical Preview migration chain mismatch. Missing={sorted(set(EXPECTED)-set(actual))}; "
    f"unexpected={sorted(set(actual)-set(EXPECTED))}"
)

db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")
# Start from a truly empty D1 database, matching the newly created EU Preview target.
for name in EXPECTED:
    db.executescript((MIGRATIONS / name).read_text(encoding="utf-8"))

violations = db.execute("PRAGMA foreign_key_check").fetchall()
assert not violations, f"Canonical migration chain creates foreign-key violations: {violations[:10]}"

tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
required = {
    "users", "sessions", "clients", "intervenants", "missions",
    "auth_login_rate_limits", "supra_audit_events",
    "supra_approval_requests", "supra_approval_votes", "supra_approval_events",
    "organizations", "organization_memberships",
    "home_service_requests", "home_service_quotes", "home_service_provider_checks",
    "home_service_assignments", "home_service_visits", "home_service_evidence",
    "home_service_disputes", "home_service_recurring_plans", "home_service_events",
    "home_service_availability_slots", "home_service_visit_idempotency",
    "vtc_operator_compliance", "vtc_platform_compliance", "vtc_operator_vigilance_checks",
    "vtc_driver_profiles", "vtc_vehicles", "vtc_driver_documents", "vtc_service_zones",
    "vtc_quotes", "vtc_bookings", "vtc_booking_idempotency", "vtc_booking_events",
    "vtc_payment_intents", "vtc_incidents", "vtc_reviews",
}
assert required <= tables, f"Canonical migration chain missing tables: {sorted(required-tables)}"

# The visit idempotency journal is scoped to tenant + actor + operation + visit + key.
journal_columns = {row[1] for row in db.execute("PRAGMA table_info(home_service_visit_idempotency)")}
assert {"organization_id", "actor_user_id", "operation", "resource_id", "idempotency_key", "request_hash", "response_json"} <= journal_columns
journal_indexes = db.execute("PRAGMA index_list(home_service_visit_idempotency)").fetchall()
unique_scopes = []
for index in journal_indexes:
    if index[2]:
        unique_scopes.append(tuple(row[2] for row in db.execute(f"PRAGMA index_info('{index[1]}')")))
assert ("organization_id", "actor_user_id", "operation", "resource_id", "idempotency_key") in unique_scopes, (
    f"Visit idempotency uniqueness is not tenant/actor/resource scoped: {unique_scopes}"
)
journal_fks = db.execute("PRAGMA foreign_key_list(home_service_visit_idempotency)").fetchall()
assert any(row[2] == "home_service_visits" and row[3] == "organization_id" for row in journal_fks)
assert any(row[2] == "organization_memberships" and row[3] == "organization_id" for row in journal_fks)

print(f"PASS: all {len(EXPECTED)} canonical Preview migrations apply from an empty D1 database, creating users/sessions first; foreign_key_check=0.")


# Exercise tenant-scoped home-services workflow invariants using synthetic identities only.
db.executemany(
    """INSERT INTO users(id,role,email,first_name,last_name,password_hash,status)
       VALUES(?,?,?,?,?,?, 'active')""",
    [
        ("hs-owner-a", "gerante", "owner-a@example.test", "Owner", "A", "test-hash"),
        ("hs-client-a", "client", "client-a@example.test", "Client", "A", "test-hash"),
        ("hs-provider-a", "intervenant", "provider-a@example.test", "Provider", "A", "test-hash"),
        ("hs-provider-b", "intervenant", "provider-b@example.test", "Provider", "B", "test-hash"),
    ],
)
db.executemany(
    """INSERT INTO organizations(id,slug,name,country_code,status,created_by_user_id,creation_key)
       VALUES(?,?,?,'FR','ACTIVE',?,?)""",
    [
        ("hs-org-a", "hs-org-a", "Home Services A", "hs-owner-a", "create-a"),
        ("hs-org-b", "hs-org-b", "Home Services B", "hs-owner-a", "create-b"),
    ],
)
db.executemany(
    """INSERT INTO organization_memberships(id,organization_id,user_id,role,status)
       VALUES(?,?,?,?,'ACTIVE')""",
    [
        ("hs-m-owner-a", "hs-org-a", "hs-owner-a", "OWNER"),
        ("hs-m-client-a", "hs-org-a", "hs-client-a", "CLIENT"),
        ("hs-m-provider-a", "hs-org-a", "hs-provider-a", "INTERVENANT"),
        ("hs-m-provider-b", "hs-org-b", "hs-provider-b", "INTERVENANT"),
    ],
)

# VTC actor references must be members of the same tenant at the database layer.
db.execute(
    """INSERT INTO vtc_operator_vigilance_checks
       (id,organization_id,check_type,reviewed_by_user_id)
       VALUES('vtc-vigilance-reviewer-a','hs-org-a','REVTC_REGISTRATION_NOT_LOANED','hs-owner-a')"""
)
try:
    db.execute(
        """INSERT INTO vtc_operator_vigilance_checks
           (id,organization_id,check_type,reviewed_by_user_id)
           VALUES('vtc-vigilance-reviewer-cross-tenant','hs-org-a','UNDECLARED_WORK','hs-provider-b')"""
    )
    raise AssertionError("Cross-tenant VTC reviewer unexpectedly passed the membership foreign key")
except sqlite3.IntegrityError:
    pass

db.execute(
    """INSERT INTO vtc_booking_idempotency
       (organization_id,actor_user_id,idempotency_key,request_hash)
       VALUES('hs-org-a','hs-owner-a','vtc-booking-key-valid',lower(hex(zeroblob(32))))"""
)
try:
    db.execute(
        """INSERT INTO vtc_booking_idempotency
           (organization_id,actor_user_id,idempotency_key,request_hash)
           VALUES('hs-org-a','hs-provider-b','vtc-booking-key-cross-tenant',lower(hex(zeroblob(32))))"""
    )
    raise AssertionError("Cross-tenant VTC idempotency actor unexpectedly passed the membership foreign key")
except sqlite3.IntegrityError:
    pass


db.execute(
    """INSERT INTO home_service_requests
       (id,organization_id,client_user_id,service_code,idempotency_key)
       VALUES('hs-request-a','hs-org-a','hs-client-a','CLEANING','client-request-1')"""
)
db.execute(
    """INSERT INTO home_service_quotes
       (id,organization_id,request_id,version,total_amount_minor,provider_amount_minor,platform_fee_minor,status,idempotency_key)
       VALUES('hs-quote-a','hs-org-a','hs-request-a',1,10000,8000,2000,'DRAFT','quote-key-a-0001')"""
)
# Request and quote transitions are explicit; clients must accept their own quote.
try:
    db.execute("UPDATE home_service_requests SET status='ACCEPTED' WHERE id='hs-request-a'")
    raise AssertionError("Invalid direct request transition unexpectedly succeeded")
except sqlite3.IntegrityError:
    pass
db.execute("UPDATE home_service_requests SET status='QUALIFYING' WHERE id='hs-request-a'")
try:
    db.execute("UPDATE home_service_requests SET safety_review_status='CLEARED', safety_reviewed_by_user_id='hs-client-a' WHERE id='hs-request-a'")
    raise AssertionError("Client self-cleared home safety review")
except sqlite3.IntegrityError:
    pass
db.execute("UPDATE home_service_requests SET safety_review_status='CLEARED', safety_reviewed_by_user_id='hs-owner-a' WHERE id='hs-request-a'")
db.execute("UPDATE home_service_quotes SET status='ISSUED', reviewed_by_user_id='hs-owner-a' WHERE id='hs-quote-a'")
db.execute("UPDATE home_service_requests SET status='QUOTED' WHERE id='hs-request-a'")
try:
    db.execute("UPDATE home_service_quotes SET status='ACCEPTED', accepted_by_user_id='hs-owner-a' WHERE id='hs-quote-a'")
    raise AssertionError("Non-client quote acceptance unexpectedly succeeded")
except sqlite3.IntegrityError:
    pass
db.execute("UPDATE home_service_quotes SET status='ACCEPTED', accepted_by_user_id='hs-client-a' WHERE id='hs-quote-a'")
db.execute("UPDATE home_service_requests SET status='ACCEPTED' WHERE id='hs-request-a'")
for check_type, scope in [
    ("SKILL", "CLEANING"),
    ("INSURANCE", "*"),
    ("IDENTITY", "*"),
    ("RIGHT_TO_WORK", "*"),
]:
    db.execute(
        """INSERT INTO home_service_provider_checks
           (id,organization_id,provider_user_id,check_type,scope_code,outcome,checked_at,expires_at,reviewed_by_user_id)
           VALUES(?,?,?,?,?,'PASS',datetime('now'),date('now','+30 day'),'hs-owner-a')""",
        (f"hs-check-{check_type.lower()}", "hs-org-a", "hs-provider-a", check_type, scope),
    )
db.execute(
    """INSERT INTO home_service_availability_slots
       (id,organization_id,provider_user_id,service_code,starts_at,ends_at,idempotency_key)
       VALUES('hs-slot-legacy','hs-org-a','hs-provider-a','CLEANING',
              '2099-02-02T09:00:00Z','2099-02-02T11:00:00Z','legacy-slot-key-001')"""
)
db.execute(
    """INSERT INTO home_service_assignments
       (id,organization_id,request_id,quote_id,provider_user_id,availability_slot_id,proposed_by_user_id,idempotency_key)
       VALUES('hs-assignment-a','hs-org-a','hs-request-a','hs-quote-a','hs-provider-a',
              'hs-slot-legacy','hs-owner-a','legacy-proposal-001')"""
)
db.execute(
    "UPDATE home_service_assignments SET status='ACCEPTED', accepted_at=CURRENT_TIMESTAMP, responded_at=CURRENT_TIMESTAMP, responded_by_user_id='hs-provider-a' WHERE id='hs-assignment-a'"
)

# A provider belonging only to another organization cannot be assigned across tenants.
try:
    db.execute(
        """INSERT INTO home_service_assignments
           (id,organization_id,request_id,provider_user_id)
           VALUES('hs-cross-tenant','hs-org-a','hs-request-a','hs-provider-b')"""
    )
    raise AssertionError("Cross-tenant provider assignment unexpectedly succeeded")
except sqlite3.IntegrityError:
    pass

# A newer failed check supersedes an older PASS and blocks a later assignment.
db.execute(
    """INSERT INTO home_service_provider_checks
       (id,organization_id,provider_user_id,check_type,scope_code,outcome,checked_at,expires_at,reviewed_by_user_id)
       VALUES('hs-check-skill-fail','hs-org-a','hs-provider-a','SKILL','CLEANING','FAIL',
              '2099-01-01T00:00:00Z','2099-12-31','hs-owner-a')"""
)
db.execute(
    """INSERT INTO home_service_requests
       (id,organization_id,client_user_id,service_code,idempotency_key)
       VALUES('hs-request-b','hs-org-a','hs-client-a','CLEANING','client-request-2')"""
)
db.execute("UPDATE home_service_requests SET safety_review_status='CLEARED',safety_reviewed_by_user_id='hs-owner-a' WHERE id='hs-request-b'")
db.execute("UPDATE home_service_requests SET status='QUALIFYING' WHERE id='hs-request-b'")
db.execute(
    """INSERT INTO home_service_quotes
       (id,organization_id,request_id,version,total_amount_minor,provider_amount_minor,platform_fee_minor,idempotency_key)
       VALUES('hs-quote-b','hs-org-a','hs-request-b',1,10000,8000,2000,'quote-key-b-0001')"""
)
db.execute("UPDATE home_service_quotes SET status='ISSUED',reviewed_by_user_id='hs-owner-a' WHERE id='hs-quote-b'")
db.execute("UPDATE home_service_requests SET status='QUOTED' WHERE id='hs-request-b'")
db.execute("UPDATE home_service_quotes SET status='ACCEPTED',accepted_by_user_id='hs-client-a' WHERE id='hs-quote-b'")
db.execute("UPDATE home_service_requests SET status='ACCEPTED' WHERE id='hs-request-b'")
db.execute(
    """INSERT INTO home_service_availability_slots
       (id,organization_id,provider_user_id,service_code,starts_at,ends_at,idempotency_key)
       VALUES('hs-slot-blocked','hs-org-a','hs-provider-a','CLEANING',
              '2099-02-03T09:00:00Z','2099-02-03T11:00:00Z','blocked-slot-key-001')"""
)
db.execute(
    """INSERT INTO home_service_assignments
       (id,organization_id,request_id,quote_id,provider_user_id,availability_slot_id,proposed_by_user_id,idempotency_key)
       VALUES('hs-assignment-blocked','hs-org-a','hs-request-b','hs-quote-b','hs-provider-a',
              'hs-slot-blocked','hs-owner-a','blocked-proposal-001')"""
)
try:
    db.execute("UPDATE home_service_assignments SET status='ACCEPTED', responded_at=CURRENT_TIMESTAMP, responded_by_user_id='hs-provider-a' WHERE id='hs-assignment-blocked'")
    raise AssertionError("Assignment accepted despite newer failed skill check")
except sqlite3.IntegrityError as exc:
    assert "HOME_SERVICE_PROVIDER_NOT_ELIGIBLE" in str(exc)
db.execute("UPDATE home_service_assignments SET status='CANCELLED' WHERE id='hs-assignment-blocked'")

# Check history is append-only.
try:
    db.execute("UPDATE home_service_provider_checks SET outcome='PASS' WHERE id='hs-check-skill-fail'")
    raise AssertionError("Provider check history unexpectedly mutable")
except sqlite3.IntegrityError:
    pass
try:
    db.execute("DELETE FROM home_service_provider_checks WHERE id='hs-check-skill-fail'")
    raise AssertionError("Provider check history unexpectedly deletable")
except sqlite3.IntegrityError:
    pass

# Visits require an accepted assignment and evidence/event records are immutable.
db.execute(
    """INSERT INTO home_service_visits
       (id,organization_id,request_id,assignment_id,scheduled_start_at,scheduled_end_at)
       VALUES('hs-visit-a','hs-org-a','hs-request-a','hs-assignment-a',
              '2099-02-02T09:00:00Z','2099-02-02T11:00:00Z')"""
)
db.execute(
    """INSERT INTO home_service_evidence
       (id,organization_id,request_id,visit_id,submitted_by_user_id,evidence_type,object_key,consent_recorded_at)
       VALUES('hs-evidence-a','hs-org-a','hs-request-a','hs-visit-a','hs-provider-a',
              'AFTER','private/home-services/evidence-a','2099-02-02T11:00:00Z')"""
)
db.execute(
    """INSERT INTO home_service_events
       (id,organization_id,request_id,actor_user_id,event_type,evidence_hash)
       VALUES('hs-event-a','hs-org-a','hs-request-a','hs-owner-a','TEST_EVENT',lower(hex(zeroblob(32))))"""
)
try:
    db.execute("UPDATE home_service_evidence SET object_key='private/altered' WHERE id='hs-evidence-a'")
    raise AssertionError("Completion evidence unexpectedly mutable")
except sqlite3.IntegrityError:
    pass
try:
    db.execute("DELETE FROM home_service_evidence WHERE id='hs-evidence-a'")
    raise AssertionError("Completion evidence unexpectedly deletable")
except sqlite3.IntegrityError:
    pass
try:
    db.execute("UPDATE home_service_events SET event_type='ALTERED' WHERE id='hs-event-a'")
    raise AssertionError("Home-services audit event unexpectedly mutable")
except sqlite3.IntegrityError:
    pass
try:
    db.execute("DELETE FROM home_service_events WHERE id='hs-event-a'")
    raise AssertionError("Home-services audit event unexpectedly deletable")
except sqlite3.IntegrityError:
    pass

db.execute(
    """INSERT INTO home_service_recurring_plans
       (id,organization_id,client_user_id,service_code,address_object_key,cadence,next_occurrence_at)
       VALUES('hs-recurring-a','hs-org-a','hs-client-a','CLEANING',
              'private/home-services/address-a','WEEKLY','2099-02-08T09:00:00Z')"""
)
print("PASS: home-services tenant scoping, provider eligibility, latest-check revocation, append-only evidence and recurring-plan schema.")

# The previous synthetic SKILL check intentionally failed in 2099; append a newer
# verified record to exercise a valid provider response after re-verification.
db.execute(
    """INSERT INTO home_service_provider_checks
       (id,organization_id,provider_user_id,check_type,scope_code,outcome,checked_at,expires_at,reviewed_by_user_id)
       VALUES('hs-check-skill-renewed','hs-org-a','hs-provider-a','SKILL','CLEANING','PASS',
              '2100-01-01T00:00:00Z','2101-12-31','hs-owner-a')"""
)
# Availability slots reject overlaps and reserve atomically for a single proposed assignment.
db.execute(
    """INSERT INTO home_service_availability_slots
       (id,organization_id,provider_user_id,service_code,starts_at,ends_at,idempotency_key)
       VALUES('hs-slot-a','hs-org-a','hs-provider-a','CLEANING',
              '2099-03-01T09:00:00Z','2099-03-01T11:00:00Z','slot-key-0001')"""
)
try:
    db.execute(
        """INSERT INTO home_service_availability_slots
           (id,organization_id,provider_user_id,service_code,starts_at,ends_at,idempotency_key)
           VALUES('hs-slot-overlap','hs-org-a','hs-provider-a','CLEANING',
                  '2099-03-01T10:00:00Z','2099-03-01T12:00:00Z','slot-key-0002')"""
    )
    raise AssertionError("Overlapping provider availability unexpectedly succeeded")
except sqlite3.IntegrityError as exc:
    assert "HOME_SERVICE_AVAILABILITY_OVERLAP" in str(exc)

# Database-level checks reject unparseable timestamps as well as reversed windows.
try:
    db.execute(
        """INSERT INTO home_service_availability_slots
           (id,organization_id,provider_user_id,service_code,starts_at,ends_at,idempotency_key)
           VALUES('hs-slot-invalid-time','hs-org-a','hs-provider-a','CLEANING',
                  'not-a-date','2099-03-01T12:00:00Z','slot-invalid-time-001')"""
    )
    raise AssertionError("Unparseable availability timestamps unexpectedly succeeded")
except sqlite3.IntegrityError:
    pass

# ISO timestamps with different offsets are compared as instants, not text.
# 09:00–11:00 at +02:00 equals 07:00–09:00 UTC.
db.execute(
    """INSERT INTO home_service_availability_slots
       (id,organization_id,provider_user_id,service_code,starts_at,ends_at,idempotency_key)
       VALUES('hs-slot-offset-a','hs-org-a','hs-provider-a','CLEANING',
              '2099-03-02T09:00:00+02:00','2099-03-02T11:00:00+02:00','slot-offset-a-001')"""
)
# Exactly adjacent at 09:00 UTC is allowed (half-open intervals).
db.execute(
    """INSERT INTO home_service_availability_slots
       (id,organization_id,provider_user_id,service_code,starts_at,ends_at,idempotency_key)
       VALUES('hs-slot-adjacent','hs-org-a','hs-provider-a','CLEANING',
              '2099-03-02T09:00:00Z','2099-03-02T10:00:00Z','slot-adjacent-001')"""
)
try:
    db.execute(
        """INSERT INTO home_service_availability_slots
           (id,organization_id,provider_user_id,service_code,starts_at,ends_at,idempotency_key)
           VALUES('hs-slot-offset-overlap','hs-org-a','hs-provider-a','CLEANING',
                  '2099-03-02T08:30:00Z','2099-03-02T09:30:00Z','slot-offset-overlap-001')"""
    )
    raise AssertionError("Offset-equivalent overlapping provider availability unexpectedly succeeded")
except sqlite3.IntegrityError as exc:
    assert "HOME_SERVICE_AVAILABILITY_OVERLAP" in str(exc)

# A second organization cannot reference a slot or provider belonging to another tenant.
try:
    db.execute(
        """INSERT INTO home_service_assignments
           (id,organization_id,request_id,provider_user_id,availability_slot_id,proposed_by_user_id,idempotency_key)
           VALUES('hs-cross-slot','hs-org-b','hs-request-a','hs-provider-a','hs-slot-a','hs-owner-a','idempotency-001')"""
    )
    raise AssertionError("Cross-tenant availability assignment unexpectedly succeeded")
except sqlite3.IntegrityError:
    pass

# Only a manager can propose; the slot is held while provider response is pending.
db.execute(
    """INSERT INTO home_service_assignments
       (id,organization_id,request_id,quote_id,provider_user_id,availability_slot_id,proposed_by_user_id,idempotency_key)
       VALUES('hs-assignment-proposal','hs-org-a','hs-request-b','hs-quote-b','hs-provider-a',
              'hs-slot-a','hs-owner-a','proposal-key-001')"""
)
assert db.execute("SELECT status FROM home_service_availability_slots WHERE id='hs-slot-a'").fetchone()[0] == "HELD"
try:
    db.execute(
        """INSERT INTO home_service_assignments
           (id,organization_id,request_id,provider_user_id,availability_slot_id,proposed_by_user_id,idempotency_key)
           VALUES('hs-assignment-second','hs-org-a','hs-request-b','hs-provider-a',
                  'hs-slot-a','hs-owner-a','proposal-key-002')"""
    )
    raise AssertionError("Second active assignment for same request unexpectedly succeeded")
except sqlite3.IntegrityError:
    pass

# Provider explicit decline releases the slot; the history row is retained.
db.execute(
    "UPDATE home_service_assignments SET status='DECLINED',responded_at=CURRENT_TIMESTAMP,responded_by_user_id='hs-provider-a' WHERE id='hs-assignment-proposal'"
)
assert db.execute("SELECT status FROM home_service_availability_slots WHERE id='hs-slot-a'").fetchone()[0] == "OPEN"

# A fresh proposal can then be accepted; accepted assignments book the slot.
db.execute(
    """INSERT INTO home_service_assignments
       (id,organization_id,request_id,quote_id,provider_user_id,availability_slot_id,proposed_by_user_id,idempotency_key)
       VALUES('hs-assignment-proposal-2','hs-org-a','hs-request-b','hs-quote-b','hs-provider-a',
              'hs-slot-a','hs-owner-a','proposal-key-003')"""
)
db.execute(
    "UPDATE home_service_assignments SET status='ACCEPTED',accepted_at=CURRENT_TIMESTAMP,responded_at=CURRENT_TIMESTAMP,responded_by_user_id='hs-provider-a' WHERE id='hs-assignment-proposal-2'"
)
assert db.execute("SELECT status FROM home_service_availability_slots WHERE id='hs-slot-a'").fetchone()[0] == "BOOKED"
try:
    db.execute("UPDATE home_service_availability_slots SET status='OPEN' WHERE id='hs-slot-a'")
    raise AssertionError("Booked availability slot unexpectedly reopened")
except sqlite3.IntegrityError:
    pass

print("PASS: home-services availability overlap prevention, tenant isolation, proposal idempotency, single-active assignment, slot hold/release/booking.")


# A visit can be created only once for an accepted assignment and its exact booked slot.
db.execute(
    """INSERT INTO home_service_visits
       (id,organization_id,request_id,assignment_id,scheduled_start_at,scheduled_end_at)
       VALUES('hs-visit-lifecycle-a','hs-org-a','hs-request-b','hs-assignment-proposal-2',
              '2099-03-01T09:00:00Z','2099-03-01T11:00:00Z')"""
)
try:
    db.execute(
        """INSERT INTO home_service_visits
           (id,organization_id,request_id,assignment_id,scheduled_start_at,scheduled_end_at)
           VALUES('hs-visit-duplicate','hs-org-a','hs-request-b','hs-assignment-proposal-2',
                  '2099-03-01T09:00:00Z','2099-03-01T11:00:00Z')"""
    )
    raise AssertionError("Second visit for one assignment unexpectedly succeeded")
except sqlite3.IntegrityError:
    pass

# The database rejects skipped transitions and incomplete completion timestamps.
try:
    db.execute("UPDATE home_service_visits SET status='COMPLETED',completed_at=CURRENT_TIMESTAMP WHERE id='hs-visit-lifecycle-a'")
    raise AssertionError("Visit skipped directly to COMPLETED")
except sqlite3.IntegrityError:
    pass

assert db.execute("SELECT status FROM home_service_requests WHERE id='hs-request-b'").fetchone()[0] == "SCHEDULED"
db.execute(
    "UPDATE home_service_visits SET status='PROVIDER_ON_SITE',started_at=CURRENT_TIMESTAMP WHERE id='hs-visit-lifecycle-a'"
)
assert db.execute("SELECT status FROM home_service_requests WHERE id='hs-request-b'").fetchone()[0] == "SCHEDULED"
try:
    db.execute("UPDATE home_service_visits SET status='NO_SHOW' WHERE id='hs-visit-lifecycle-a'")
    raise AssertionError("Visit marked NO_SHOW after provider arrival")
except sqlite3.IntegrityError:
    pass
db.execute("UPDATE home_service_visits SET status='IN_PROGRESS' WHERE id='hs-visit-lifecycle-a'")
assert db.execute("SELECT status FROM home_service_requests WHERE id='hs-request-b'").fetchone()[0] == "IN_PROGRESS"
db.execute(
    "UPDATE home_service_visits SET status='COMPLETED',completed_at=CURRENT_TIMESTAMP WHERE id='hs-visit-lifecycle-a'"
)
assert db.execute("SELECT status FROM home_service_visits WHERE id='hs-visit-lifecycle-a'").fetchone()[0] == "COMPLETED"
assert db.execute("SELECT status FROM home_service_requests WHERE id='hs-request-b'").fetchone()[0] == "COMPLETED"
try:
    db.execute("UPDATE home_service_visits SET scheduled_start_at='2099-03-01T10:00:00Z' WHERE id='hs-visit-lifecycle-a'")
    raise AssertionError("Visit schedule unexpectedly mutable")
except sqlite3.IntegrityError:
    pass
try:
    db.execute("DELETE FROM home_service_visits WHERE id='hs-visit-lifecycle-a'")
    raise AssertionError("Completed visit history unexpectedly deletable")
except sqlite3.IntegrityError:
    pass

print("PASS: home-services visit uniqueness, booked-slot integrity, synchronized request/visit states, guarded transitions and retained visit history.")

# The persistent transition journal is unique per organization, actor, operation, visit and key.
db.execute(
    """INSERT INTO home_service_visit_idempotency
       (id,organization_id,actor_user_id,operation,resource_id,idempotency_key,request_hash,response_json)
       VALUES('hs-visit-idem-a','hs-org-a','hs-provider-a','VISIT_STATUS','hs-visit-lifecycle-a',
              'same-visit-key-0001',lower(hex(zeroblob(32))),'{"ok":1,"visit":{"id":"hs-visit-lifecycle-a","status":"COMPLETED"}}')"""
)
try:
    db.execute(
        """INSERT INTO home_service_visit_idempotency
           (id,organization_id,actor_user_id,operation,resource_id,idempotency_key,request_hash,response_json)
           VALUES('hs-visit-idem-duplicate','hs-org-a','hs-provider-a','VISIT_STATUS','hs-visit-lifecycle-a',
                  'same-visit-key-0001',lower(hex(zeroblob(32))),'{"ok":1,"visit":{"id":"hs-visit-lifecycle-a","status":"COMPLETED"}}')"""
    )
    raise AssertionError("Duplicate visit idempotency key unexpectedly succeeded")
except sqlite3.IntegrityError:
    pass
# A different actor can use the same opaque key without colliding with another actor's journal.
db.execute(
    """INSERT INTO home_service_visit_idempotency
       (id,organization_id,actor_user_id,operation,resource_id,idempotency_key,request_hash,response_json)
       VALUES('hs-visit-idem-other-actor','hs-org-a','hs-owner-a','VISIT_STATUS','hs-visit-lifecycle-a',
              'same-visit-key-0001',lower(hex(zeroblob(32))),'{"ok":1,"visit":{"id":"hs-visit-lifecycle-a","status":"COMPLETED"}}')"""
)
try:
    db.execute(
        """INSERT INTO home_service_visit_idempotency
           (id,organization_id,actor_user_id,operation,resource_id,idempotency_key,request_hash,response_json)
           VALUES('hs-visit-idem-wrong-actor','hs-org-a','hs-provider-b','VISIT_STATUS','hs-visit-lifecycle-a',
                  'wrong-tenant-key-0001',lower(hex(zeroblob(32))),'{"ok":1,"visit":{"id":"hs-visit-lifecycle-a","status":"COMPLETED"}}')"""
    )
    raise AssertionError("Actor without membership in this organization unexpectedly wrote an idempotency record")
except sqlite3.IntegrityError:
    pass
assert db.execute("SELECT COUNT(*) FROM home_service_visit_idempotency WHERE organization_id='hs-org-a' AND resource_id='hs-visit-lifecycle-a'").fetchone()[0] == 2

print("PASS: visit transition journal uniqueness, actor isolation and membership foreign key.");



# Visual evidence consent is explicit, client-owned and append-only.
db.execute(
    """INSERT INTO home_service_visit_evidence_consents
       (id,organization_id,request_id,visit_id,actor_user_id,action,scope)
       VALUES('hs-consent-grant-a','hs-org-a','hs-request-b','hs-visit-lifecycle-a',
              'hs-client-a','GRANTED','VISUAL_EVIDENCE')"""
)
assert db.execute(
    "SELECT action FROM home_service_visit_evidence_consents WHERE organization_id='hs-org-a' AND visit_id='hs-visit-lifecycle-a' ORDER BY rowid DESC LIMIT 1"
).fetchone()[0] == "GRANTED"
try:
    db.execute(
        """INSERT INTO home_service_visit_evidence_consents
           (id,organization_id,request_id,visit_id,actor_user_id,action,scope)
           VALUES('hs-consent-provider-a','hs-org-a','hs-request-b','hs-visit-lifecycle-a',
                  'hs-provider-a','GRANTED','VISUAL_EVIDENCE')"""
    )
    raise AssertionError("Provider unexpectedly granted client photo consent")
except sqlite3.IntegrityError:
    pass
db.execute(
    """INSERT INTO home_service_visit_evidence_consents
       (id,organization_id,request_id,visit_id,actor_user_id,action,scope)
       VALUES('hs-consent-revoke-a','hs-org-a','hs-request-b','hs-visit-lifecycle-a',
              'hs-client-a','REVOKED','VISUAL_EVIDENCE')"""
)
assert db.execute(
    "SELECT action FROM home_service_visit_evidence_consents WHERE organization_id='hs-org-a' AND visit_id='hs-visit-lifecycle-a' ORDER BY rowid DESC LIMIT 1"
).fetchone()[0] == "REVOKED"
try:
    db.execute("UPDATE home_service_visit_evidence_consents SET action='GRANTED' WHERE id='hs-consent-grant-a'")
    raise AssertionError("Consent history unexpectedly mutable")
except sqlite3.IntegrityError:
    pass
assert db.execute("SELECT content_type,byte_size FROM home_service_evidence WHERE id='hs-evidence-a'").fetchone() == ("application/octet-stream", 0)

print("PASS: client-owned visual evidence consent grant/revocation is append-only; evidence metadata columns exist.")


# Disputes can only be opened by a request participant and preserve lifecycle history.
db.execute(
    """INSERT INTO home_service_disputes
       (id,organization_id,request_id,opened_by_user_id,category)
       VALUES('hs-dispute-a','hs-org-a','hs-request-a','hs-client-a','QUALITY')"""
)
try:
    db.execute(
        """INSERT INTO home_service_disputes
           (id,organization_id,request_id,opened_by_user_id,category)
           VALUES('hs-dispute-duplicate','hs-org-a','hs-request-a','hs-provider-a','DAMAGE')"""
    )
    raise AssertionError("Second active dispute for request unexpectedly succeeded")
except sqlite3.IntegrityError:
    pass
try:
    db.execute(
        """INSERT INTO home_service_disputes
           (id,organization_id,request_id,opened_by_user_id,category)
           VALUES('hs-dispute-manager','hs-org-a','hs-request-a','hs-owner-a','OTHER')"""
    )
    raise AssertionError("Unrelated manager unexpectedly opened a participant dispute")
except sqlite3.IntegrityError:
    pass
db.execute("UPDATE home_service_disputes SET status='INVESTIGATING' WHERE id='hs-dispute-a'")
db.execute("UPDATE home_service_disputes SET status='RESOLVED' WHERE id='hs-dispute-a'")
db.execute("UPDATE home_service_disputes SET status='CLOSED' WHERE id='hs-dispute-a'")
assert db.execute("SELECT status FROM home_service_disputes WHERE id='hs-dispute-a'").fetchone()[0] == "CLOSED"
try:
    db.execute("UPDATE home_service_disputes SET category='BILLING' WHERE id='hs-dispute-a'")
    raise AssertionError("Dispute category unexpectedly mutable")
except sqlite3.IntegrityError:
    pass
try:
    db.execute("DELETE FROM home_service_disputes WHERE id='hs-dispute-a'")
    raise AssertionError("Dispute history unexpectedly deletable")
except sqlite3.IntegrityError:
    pass

print("PASS: home-services dispute participant authorization, one active case per request, guarded status transitions and retained history.")
