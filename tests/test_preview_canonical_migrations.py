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
    "0024_nullable_tenant_scope_columns.sql",
    "0025_payment_tenant_scope.sql",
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


TENANT_SCOPED_TABLES = [
    "clients", "intervenants", "missions", "paiements", "disponibilites",
    "tarifs",
    "trust_verifications",
    "copilot_growth_actions",
    "identity_verifications",
    "evaluations", "documents", "conflits", "journal", "business_profiles",
    "pricing_route_estimates", "pricing_quotes", "wallets", "payment_wallet_ledger",
    "copilot_interactions", "copilot_action_plans", "commercial_prospects",
    "recruitment_candidates", "sales_results", "finance_workspace_entries",
    "finance_export_log", "finance_resolution_cases", "promotions",
    "promotion_recommendations", "commercial_events", "client_value_scores",
    "strategic_alerts", "operational_cases", "case_actions", "copilot_log",
    "activity_journal", "commercial_tasks", "recruitment_tasks", "complaints",
    "accounting_ledger", "business_expenses", "notification_outbox",
    "compliance_events", "support_cases", "support_case_events", "action_outbox",
    "copilot_briefings", "loyalty_events", "loyalty_balances", "quality_events",
    "b2b_leads", "capacity_snapshots", "finance_forecasts", "mission_security",
    "mission_security_attempts", "security_audit", "document_security_scans",
    "supra_audit_events", "payment_transactions", "payout_requests",
    "payment_disputes", "payment_reconciliation", "payment_audit",
]
for table in TENANT_SCOPED_TABLES:
    columns = {row[1]: row for row in db.execute(f'PRAGMA table_info("{table}")')}
    assert "tenant_id" in columns, f"{table} missing tenant_id"
    assert columns["tenant_id"][3] == 0, f"{table}.tenant_id must remain nullable"
    foreign_keys = db.execute(f'PRAGMA foreign_key_list("{table}")').fetchall()
    assert any(row[2] == "organizations" and row[3] == "tenant_id" and row[4] == "id" for row in foreign_keys), (
        f"{table}.tenant_id must reference organizations(id)"
    )
    indexes = {row[1] for row in db.execute(f'PRAGMA index_list("{table}")')}
    assert f"idx_{table}_tenant_id" in indexes, f"{table} missing tenant index"


# The historical mapping report must be executable against the canonical schema
# and remains read-only. Empty database is intentional: this checks SQL shape,
# not the truth of any historical ownership mapping.
audit_path = ROOT / "scripts" / "tenant-backfill-audit.sql"
audit_sql = audit_path.read_text(encoding="utf-8")
audit_executable = "\n".join(line for line in audit_sql.splitlines() if not line.lstrip().startswith("--"))
for keyword in ("INSERT", "UPDATE", "DELETE", "REPLACE", "ALTER", "DROP", "CREATE", "ATTACH", "DETACH"):
    import re
    assert not re.search(r"\b" + keyword + r"\b", audit_executable, re.IGNORECASE), (
        f"Tenant backfill audit must be read-only; found {keyword}"
    )
db.executescript(audit_sql)

# Upgrade compatibility: the runtime payment schema may pre-exist the canonical
# tenant migration on an older Preview database. Verify 0025 adds the columns
# rather than assuming all payment tables were newly created by this chain.
legacy_payment_db = sqlite3.connect(":memory:")
legacy_payment_db.execute("PRAGMA foreign_keys = ON")
legacy_payment_db.execute("""
CREATE TABLE organizations (
  id TEXT PRIMARY KEY NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  creation_key TEXT NOT NULL
)
""")
legacy_payment_db.executescript((ROOT / "migrations" / "0005_payment_runtime_schema.sql").read_text(encoding="utf-8"))
legacy_payment_db.executescript((MIGRATIONS / "0025_payment_tenant_scope.sql").read_text(encoding="utf-8"))
for table in ("payment_transactions", "payout_requests", "payment_disputes", "payment_reconciliation", "payment_audit"):
    columns = {row[1]: row for row in legacy_payment_db.execute(f'PRAGMA table_info("{table}")')}
    assert "tenant_id" in columns, f"legacy {table} did not receive tenant_id"
    assert columns["tenant_id"][3] == 0, f"legacy {table}.tenant_id must remain nullable"
    foreign_keys = legacy_payment_db.execute(f'PRAGMA foreign_key_list("{table}")').fetchall()
    assert any(row[2] == "organizations" and row[3] == "tenant_id" for row in foreign_keys), (
        f"legacy {table}.tenant_id must reference organizations(id)"
    )
assert not legacy_payment_db.execute("PRAGMA foreign_key_check").fetchall()

violations = db.execute("PRAGMA foreign_key_check").fetchall()
assert not violations, f"Canonical migration chain creates foreign-key violations: {violations[:10]}"

tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
required = {
    "tenant_backfill_reviews", "organization_creation_requests",
    "users", "sessions", "clients", "intervenants", "missions",
    "auth_login_rate_limits", "supra_audit_events",
    "supra_approval_requests", "supra_approval_votes", "supra_approval_events",
    "organizations", "organization_memberships",
}
assert required <= tables, f"Canonical migration chain missing tables: {sorted(required-tables)}"



# Synthetic two-tenant isolation exercise on this disposable in-memory SQLite DB.
# This is a local SQL/ownership regression test, NOT a live Cloudflare D1 E2E proof.
users = [
    ("user-a", "OWNER", "a@example.invalid", "Tenant", "A", "x"),
    ("user-b", "OWNER", "b@example.invalid", "Tenant", "B", "x"),
    ("user-unassigned", "CLIENT", "unassigned@example.invalid", "Old", "Record", "x"),
]
db.executemany(
    "INSERT INTO users (id, role, email, first_name, last_name, password_hash) VALUES (?, ?, ?, ?, ?, ?)",
    users,
)
db.executemany(
    """INSERT INTO organizations (id, slug, name, created_by_user_id, creation_key)
       VALUES (?, ?, ?, ?, ?)""",
    [
        ("org-a", "org-a", "Organization A", "user-a", "create-a"),
        ("org-b", "org-b", "Organization B", "user-b", "create-b"),
    ],
)
db.executemany(
    """INSERT INTO organization_memberships (id, organization_id, user_id, role, status)
       VALUES (?, ?, ?, 'OWNER', 'ACTIVE')""",
    [("membership-a", "org-a", "user-a"), ("membership-b", "org-b", "user-b")],
)
db.executemany(
    "INSERT INTO clients (id, user_id, tenant_id) VALUES (?, ?, ?)",
    [("client-a", "user-a", "org-a"), ("client-b", "user-b", "org-b")],
)
db.execute("INSERT INTO prestations (id, name) VALUES ('service-1', 'Service test')")
db.executemany(
    """INSERT INTO missions (id, client_id, prestation_id, start_at, tenant_id)
       VALUES (?, ?, 'service-1', '2026-12-13T10:00:00Z', ?)""",
    [("mission-a", "client-a", "org-a"), ("mission-b", "client-b", "org-b")],
)
db.executemany(
    """INSERT INTO payment_transactions
       (id, idempotency_key, type, status, gross_cents, tenant_id)
       VALUES (?, ?, 'CHARGE', 'PENDING', 1000, ?)""",
    [("payment-a", "idem-a", "org-a"), ("payment-b", "idem-b", "org-b")],
)
# An old/unassigned record must remain invisible to both tenants.
db.execute(
    "INSERT INTO clients (id, user_id, tenant_id) VALUES ('client-unassigned', 'user-unassigned', NULL)"
)

def tenant_rows(sql, tenant_id, *params):
    return db.execute(sql, (tenant_id, *params)).fetchall()

assert [row[0] for row in tenant_rows(
    "SELECT id FROM clients WHERE tenant_id = ? ORDER BY id", "org-a"
)] == ["client-a"]
assert [row[0] for row in tenant_rows(
    "SELECT id FROM clients WHERE tenant_id = ? ORDER BY id", "org-b"
)] == ["client-b"]
assert tenant_rows(
    "SELECT id FROM missions WHERE tenant_id = ? AND id = ?", "org-a", "mission-b"
) == [], "Tenant A must not read Tenant B mission by direct identifier"
assert tenant_rows(
    "SELECT id FROM payment_transactions WHERE tenant_id = ? AND id = ?", "org-a", "payment-b"
) == [], "Tenant A must not read Tenant B payment by direct identifier"
changed = db.execute(
    "UPDATE missions SET status = 'cancelled' WHERE id = ? AND tenant_id = ?",
    ("mission-b", "org-a"),
).rowcount
assert changed == 0, "Tenant A must not mutate Tenant B mission by direct identifier"
assert db.execute("SELECT status FROM missions WHERE id='mission-b'").fetchone()[0] == "requested"
assert tenant_rows(
    "SELECT id FROM clients WHERE tenant_id = ?", "org-a"
) == [("client-a",)], "Unassigned historical rows must not leak into a tenant"
assert not db.execute("PRAGMA foreign_key_check").fetchall()

print(f"PASS: all {len(EXPECTED)} canonical Preview migrations apply from an empty D1 database; {len(TENANT_SCOPED_TABLES)} nullable tenant FKs/indexes verified; synthetic A/B read/write isolation + foreign_key_check=0.")
