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
    "0023_organization_membership_foundation.sql",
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
    "organizations", "organization_memberships", "organization_resource_links",
}
assert required <= tables, f"Canonical migration chain missing tables: {sorted(required-tables)}"


# Tenant foundation is additive and rejects invalid roles/statuses and duplicate memberships.
DB.execute("INSERT INTO users (id,role,email,first_name,last_name,password_hash) VALUES ('tenant-owner','GERANTE','owner@example.test','Owner','One','hash')")
DB.execute("INSERT INTO organizations (id,display_name,created_by_user_id) VALUES ('org-a','Organization A','tenant-owner')")
DB.execute("INSERT INTO organization_memberships (id,organization_id,user_id,role,status) VALUES ('m-a','org-a','tenant-owner','OWNER','active')")
try:
    DB.execute("INSERT INTO organization_memberships (id,organization_id,user_id,role,status) VALUES ('m-a2','org-a','tenant-owner','ADMIN','active')")
    raise AssertionError("duplicate organization membership unexpectedly accepted")
except sqlite3.IntegrityError:
    pass
try:
    DB.execute("INSERT INTO organization_memberships (id,organization_id,user_id,role,status) VALUES ('m-bad','org-a','tenant-owner','PLATFORM_ADMIN','active')")
    raise AssertionError("unsupported organization role unexpectedly accepted")
except sqlite3.IntegrityError:
    pass
DB.execute("INSERT INTO organization_resource_links (id,organization_id,resource_type,resource_id,linked_by_user_id) VALUES ('link-a','org-a','client','client-1','tenant-owner')")
try:
    DB.execute("INSERT INTO organization_resource_links (id,organization_id,resource_type,resource_id,linked_by_user_id) VALUES ('link-a2','org-a','client','client-1','tenant-owner')")
    raise AssertionError("duplicate organization resource link unexpectedly accepted")
except sqlite3.IntegrityError:
    pass

print(f"PASS: all {len(EXPECTED)} canonical Preview migrations apply from an empty D1 database, creating users/sessions first; tenant constraints and foreign_key_check=0.")
