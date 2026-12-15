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
    "0024_vtc_tenant_domain_foundation.sql",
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
    "vtc_driver_profiles", "vtc_vehicles", "vtc_driver_documents",
    "vtc_service_zones", "vtc_quotes", "vtc_bookings",
    "vtc_booking_idempotency", "vtc_booking_events", "vtc_payment_intents",
    "vtc_incidents", "vtc_reviews",
}
assert required <= tables, f"Canonical migration chain missing tables: {sorted(required-tables)}"

print(f"PASS: all {len(EXPECTED)} canonical Preview migrations apply from an empty D1 database, creating users/sessions first; foreign_key_check=0.")

# VTC records must all be organization-owned and must not introduce raw address,
# location, vehicle registration, or incident/review text columns.
for table in sorted(name for name in tables if name.startswith("vtc_")):
    columns = {row[1] for row in db.execute(f"PRAGMA table_info({table})")}
    assert "organization_id" in columns, f"{table} is missing organization_id"
    foreign_keys = db.execute(f"PRAGMA foreign_key_list({table})").fetchall()
    assert any(row[2] == "organizations" for row in foreign_keys), f"{table} is not FK-bound to organizations"

for table, forbidden in {
    "vtc_quotes": {"pickup_address", "dropoff_address", "pickup_latitude", "pickup_longitude", "dropoff_latitude", "dropoff_longitude"},
    "vtc_vehicles": {"registration_number"},
    "vtc_incidents": {"description"},
    "vtc_reviews": {"comment"},
}.items():
    columns = {row[1] for row in db.execute(f"PRAGMA table_info({table})")}
    assert not (columns & forbidden), f"{table} stores raw sensitive fields: {sorted(columns & forbidden)}"

# Tenant-composite foreign keys prevent a booking from attaching a quote/driver/vehicle
# belonging to another organization. A synthetic seed proves cross-tenant FK rejection.
db.execute("INSERT INTO users(id,role,email,first_name,last_name,password_hash,status) VALUES('u-vtc-a','client','vtc-a@example.test','A','Client','test-hash-a','active')")
db.execute("INSERT INTO users(id,role,email,first_name,last_name,password_hash,status) VALUES('u-vtc-b','client','vtc-b@example.test','B','Client','test-hash-b','active')")
db.execute("INSERT INTO organizations(id,slug,name,created_by_user_id,creation_key) VALUES('org-vtc-a','vtc-a','VTC A','u-vtc-a','create-a')")
db.execute("INSERT INTO organizations(id,slug,name,created_by_user_id,creation_key) VALUES('org-vtc-b','vtc-b','VTC B','u-vtc-b','create-b')")
db.execute("INSERT INTO organization_memberships(id,organization_id,user_id,role,status) VALUES('m-vtc-a','org-vtc-a','u-vtc-a','CLIENT','ACTIVE')")
db.execute("INSERT INTO organization_memberships(id,organization_id,user_id,role,status) VALUES('m-vtc-b','org-vtc-b','u-vtc-b','CLIENT','ACTIVE')")
db.execute("INSERT INTO vtc_quotes(id,organization_id,customer_user_id,pickup_location_ciphertext,dropoff_location_ciphertext,route_distance_meters,estimated_duration_seconds,estimated_fare_minor,pricing_version,expires_at) VALUES('quote-a','org-vtc-a','u-vtc-a','enc-a','enc-b',1000,300,1200,'v1','2099-01-01T00:00:00Z')")
try:
    db.execute("INSERT INTO vtc_bookings(id,organization_id,quote_id,customer_user_id,agreed_fare_minor) VALUES('booking-cross','org-vtc-b','quote-a','u-vtc-b',1200)")
    raise AssertionError("Cross-tenant VTC quote reference was unexpectedly accepted")
except sqlite3.IntegrityError:
    pass
