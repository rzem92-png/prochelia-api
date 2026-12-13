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
    "0024_tenant_business_scope.sql",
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
    if name == "0024_tenant_business_scope.sql":
        # Seed one legacy row after organization foundation but before tenant columns.
        db.execute(
            "INSERT INTO users(id, role, email, first_name, last_name, password_hash) "
            "VALUES('legacy-user', 'client', 'legacy@example.invalid', 'Legacy', 'User', 'test-hash')"
        )
        db.execute(
            "INSERT INTO organizations(id, slug, name, created_by_user_id, creation_key) "
            "VALUES('org-test', 'org-test', 'Test Organization', 'legacy-user', 'seed')"
        )
        db.execute("INSERT INTO clients(id, user_id) VALUES('legacy-client', 'legacy-user')")
    db.executescript((MIGRATIONS / name).read_text(encoding="utf-8"))

# Existing business records are intentionally left unassigned by the migration.
legacy_scope = db.execute(
    "SELECT tenant_id FROM clients WHERE id='legacy-client'"
).fetchone()
assert legacy_scope == (None,), f"Tenant migration must not guess historical ownership: {legacy_scope}"

tenant_tables = [
    "clients", "intervenants", "missions", "tarifs", "paiements", "disponibilites",
    "evaluations", "documents", "conflits", "journal", "copilot_interactions",
    "copilot_action_plans", "trust_verifications", "commercial_prospects",
    "recruitment_candidates", "copilot_growth_actions", "sales_results",
    "finance_workspace_entries", "finance_export_log", "finance_resolution_cases",
    "promotions", "promotion_recommendations", "commercial_events", "client_value_scores",
    "strategic_alerts", "support_cases", "support_case_events", "action_outbox",
    "loyalty_events", "loyalty_balances", "quality_events", "b2b_leads",
    "operational_cases", "case_actions", "copilot_log", "commercial_tasks",
    "recruitment_tasks", "complaints", "accounting_ledger", "business_expenses",
    "notification_outbox", "compliance_events", "identity_verifications",
    "mission_security", "mission_security_attempts", "security_audit",
    "document_security_scans",
]
for table in tenant_tables:
    columns = {row[1] for row in db.execute(f"PRAGMA table_info({table})")}
    assert "tenant_id" in columns, f"{table} is missing tenant_id"
    indexes = {row[1] for row in db.execute(f"PRAGMA index_list({table})")}
    assert f"idx_{table}_tenant_id" in indexes, f"{table} is missing its tenant index"

assert db.execute(
    "SELECT 1 FROM sqlite_master WHERE type='table' AND name='tenant_backfill_reviews'"
).fetchone(), "Tenant backfill review table is missing"
assert db.execute(
    "SELECT 1 FROM sqlite_master WHERE type='table' AND name='organization_creation_requests'"
).fetchone(), "Organization creation idempotency table is missing"

# The new tenant_id foreign key must reject an organization that does not exist.
try:
    db.execute("UPDATE clients SET tenant_id='org-missing' WHERE id='legacy-client'")
    raise AssertionError("tenant_id accepted a non-existent organization")
except sqlite3.IntegrityError:
    pass

db.execute("UPDATE clients SET tenant_id='org-test' WHERE id='legacy-client'")
assert db.execute(
    "SELECT tenant_id FROM clients WHERE id='legacy-client'"
).fetchone() == ("org-test",)

violations = db.execute("PRAGMA foreign_key_check").fetchall()
assert not violations, f"Canonical migration chain creates foreign-key violations: {violations[:10]}"

tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
required = {
    "users", "sessions", "clients", "intervenants", "missions",
    "auth_login_rate_limits", "supra_audit_events",
    "supra_approval_requests", "supra_approval_votes", "supra_approval_events",
    "organizations", "organization_memberships",
}
assert required <= tables, f"Canonical migration chain missing tables: {sorted(required-tables)}"

print(f"PASS: all {len(EXPECTED)} canonical Preview migrations apply from empty SQLite; 47 tenant tables/indexes present; legacy rows remain NULL; tenant FK enforced; foreign_key_check=0.")
