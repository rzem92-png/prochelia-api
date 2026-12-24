import sqlite3
import re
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
    "0024_nullable_tenant_scope_columns.sql",
    "0025_payment_tenant_scope.sql",
    "0026_organization_resource_links.sql",
    "0027_data_export_jobs.sql",
    "0028_home_services_canonical_workflow.sql",
    "0029_home_services_private_evidence.sql",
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
assert "organization_resource_links" in {
    row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")
}
assert {
    row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='index'")
} >= {"idx_org_resource_links_org", "idx_org_resource_links_resource", "idx_organizations_status"}

# Durable export schema: tenant scope is enforced by runtime authorization,
# while the schema deliberately avoids restrictive user/org FKs so verified
# erasure can redact identities and purge artifacts without FK deadlocks.
export_tables = {row[0] for row in db.execute(
    "SELECT name FROM sqlite_master WHERE type='table'"
)}
assert {"data_export_jobs", "data_export_outbox", "data_export_audit_events"} <= export_tables
assert db.execute('PRAGMA foreign_key_list("data_export_jobs")').fetchall() == []
assert db.execute('PRAGMA foreign_key_list("data_export_audit_events")').fetchall() == []
export_indexes = {row[0] for row in db.execute(
    "SELECT name FROM sqlite_master WHERE type='index'"
)}
assert {
    "idx_data_export_jobs_idempotency", "idx_data_export_jobs_queue",
    "idx_data_export_jobs_tenant",
    "idx_data_export_jobs_subject", "idx_data_export_jobs_expiry",
    "idx_data_export_outbox_dispatch", "idx_data_export_audit_job",
} <= export_indexes
export_triggers = {row[0] for row in db.execute(
    "SELECT name FROM sqlite_master WHERE type='trigger'"
)}
assert {
    "trg_data_export_outbox_transitions", "trg_data_export_job_initial_state",
    "trg_data_export_job_identity_immutable", "trg_data_export_job_status_transitions",
    "trg_data_export_job_audit_insert", "trg_data_export_job_audit_status",
    "trg_data_export_job_audit_redaction", "trg_data_export_audit_no_update",
    "trg_data_export_audit_no_delete",
} <= export_triggers

fingerprint = "a" * 64
db.execute(
    """INSERT INTO data_export_jobs
       (id, requester_user_id, scope_type, subject_user_id, idempotency_key,
        request_fingerprint, format, categories_json, expires_at, purge_after)
       VALUES (?, ?, 'PERSONAL', ?, ?, ?, 'JSON', '["profile"]',
               '2027-01-01T00:00:00Z', '2027-01-31T00:00:00Z')""",
    ("export-job-a", "user-a", "user-a", "idempotency-key-0001", fingerprint),
)
assert db.execute(
    "SELECT status FROM data_export_jobs WHERE id='export-job-a'"
).fetchone()[0] == "QUEUED"
assert db.execute(
    "SELECT status FROM data_export_outbox WHERE job_id='export-job-a'"
).fetchone()[0] == "PENDING", "Job and dispatch intent must be committed together."
assert db.execute(
    "SELECT event_type FROM data_export_audit_events WHERE job_id='export-job-a'"
).fetchone()[0] == "REQUESTED"

try:
    db.execute(
        """INSERT INTO data_export_jobs
           (id, requester_user_id, scope_type, subject_user_id, idempotency_key,
            request_fingerprint, format, categories_json, expires_at, purge_after)
           VALUES ('export-job-replay', 'user-a', 'PERSONAL', 'user-a',
                   'idempotency-key-0001', ?, 'JSON', '["profile"]',
                   '2027-01-01T00:00:00Z', '2027-01-31T00:00:00Z')""",
        ("b" * 64,),
    )
    raise AssertionError("Idempotency key reuse with a different request fingerprint was accepted.")
except sqlite3.IntegrityError:
    pass

db.execute(
    """UPDATE data_export_jobs
       SET status='RUNNING', lease_token_hash=?, lease_expires_at='2026-12-24T14:00:00Z'
       WHERE id='export-job-a'""",
    ("c" * 64,),
)
db.execute(
    """UPDATE data_export_jobs
       SET status='FINALIZING'
       WHERE id='export-job-a'"""
)
db.execute(
    """UPDATE data_export_jobs
       SET status='RUNNING', lease_token_hash=?, lease_expires_at='2026-12-24T14:05:00Z'
       WHERE id='export-job-a'""",
    ("b" * 64,),
)
db.execute(
    """UPDATE data_export_jobs
       SET status='FINALIZING'
       WHERE id='export-job-a'"""
)
db.execute(
    """UPDATE data_export_jobs SET
       status='READY', artifact_key='exports/export-job-a.enc', artifact_bytes=128,
       artifact_sha256=?, manifest_json='{}', encryption_key_version='export-kek-v1',
       download_token_hash=?, download_expires_at='2026-12-24T14:30:00Z'
       WHERE id='export-job-a'""",
    ("d" * 64, "e" * 64),
)
db.execute("UPDATE data_export_jobs SET status='EXPIRED' WHERE id='export-job-a'")
db.execute(
    """UPDATE data_export_jobs SET
       requester_user_id=NULL, subject_user_id=NULL, filters_json='{}', cursor_json=NULL,
       artifact_key=NULL, artifact_bytes=NULL, artifact_sha256=NULL, manifest_json=NULL,
       encryption_key_version=NULL, download_token_hash=NULL, download_expires_at=NULL,
       purged_at=CURRENT_TIMESTAMP, redacted_at=CURRENT_TIMESTAMP
       WHERE id='export-job-a'"""
)
assert db.execute(
    "SELECT COUNT(*) FROM data_export_audit_events WHERE job_id='export-job-a' AND event_type='IDENTITY_REDACTED'"
).fetchone()[0] == 1
assert db.execute(
    "SELECT COUNT(*) FROM data_export_audit_events WHERE job_id='export-job-a'"
).fetchone()[0] >= 5

try:
    db.execute("UPDATE data_export_audit_events SET metadata_json='{}' WHERE job_id='export-job-a'")
    raise AssertionError("Append-only export audit event was mutable.")
except sqlite3.IntegrityError:
    pass
try:
    db.execute("DELETE FROM data_export_audit_events WHERE job_id='export-job-a'")
    raise AssertionError("Append-only export audit event was deletable.")
except sqlite3.IntegrityError:
    pass

db.execute(
    """UPDATE data_export_outbox SET
       status='LEASED', lease_token_hash=?, lease_expires_at='2026-12-24T14:00:00Z'
       WHERE job_id='export-job-a'""",
    ("f" * 64,),
)
db.execute(
    """UPDATE data_export_outbox SET
       status='PUBLISHED', published_at=CURRENT_TIMESTAMP
       WHERE job_id='export-job-a'"""
)
try:
    db.execute(
        """UPDATE data_export_outbox SET status='PENDING', published_at=NULL
           WHERE job_id='export-job-a'"""
    )
    raise AssertionError("Published outbox event was allowed to transition backwards.")
except sqlite3.IntegrityError:
    pass



def normalize_sql(sql):
    return " ".join((sql or "").lower().replace("if not exists", "").split()).rstrip(";").strip()

def verify_migration_ddl(migration_name):
    migration_sql = (ROOT / "migrations-preview-canonical" / migration_name).read_text()
    for name in re.findall(r"CREATE TABLE IF NOT EXISTS\s+(\w+)", migration_sql, re.IGNORECASE):
        match = re.search(rf"CREATE TABLE IF NOT EXISTS\s+{re.escape(name)}\s*\(.*?\n\);", migration_sql, re.IGNORECASE | re.DOTALL)
        actual = db.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name=?", (name,)).fetchone()
        assert match and actual and normalize_sql(actual[0]) == normalize_sql(match.group(0)), f"Table DDL drift: {name}"
    for name in re.findall(r"CREATE\s+(?:UNIQUE\s+)?INDEX IF NOT EXISTS\s+(\w+)", migration_sql, re.IGNORECASE):
        match = re.search(rf"CREATE\s+(?:UNIQUE\s+)?INDEX IF NOT EXISTS\s+{re.escape(name)}\b[^;]*;", migration_sql, re.IGNORECASE | re.DOTALL)
        actual = db.execute("SELECT sql FROM sqlite_master WHERE type='index' AND name=?", (name,)).fetchone()
        assert match and actual and normalize_sql(actual[0]) == normalize_sql(match.group(0)), f"Index DDL drift: {name}"
    for name in re.findall(r"CREATE TRIGGER IF NOT EXISTS\s+(\w+)", migration_sql, re.IGNORECASE):
        match = re.search(rf"CREATE TRIGGER IF NOT EXISTS\s+{re.escape(name)}\b.*?END;", migration_sql, re.IGNORECASE | re.DOTALL)
        actual = db.execute("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?", (name,)).fetchone()
        assert match and actual and normalize_sql(actual[0]) == normalize_sql(match.group(0)), f"Trigger DDL drift: {name}"

for migration_name in (
    "0027_data_export_jobs.sql",
    "0028_home_services_canonical_workflow.sql",
    "0029_home_services_private_evidence.sql",
):
    verify_migration_ddl(migration_name)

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

# Existing Preview compatibility exercise: this mirrors the already-applied
# 0023 schema (display_name, lowercase status, MANAGER/PROVIDER roles), then
# applies only the pending 0024/0025 migrations. Fictitious accounts use .invalid
# emails and non-authenticatable test hashes; no credentials or real payments.
preview_upgrade_db = sqlite3.connect(":memory:")
preview_upgrade_db.execute("PRAGMA foreign_keys = ON")
for name in EXPECTED[:23]:
    preview_upgrade_db.executescript((MIGRATIONS / name).read_text(encoding="utf-8"))
preview_upgrade_db.executescript((MIGRATIONS / "0023_organization_membership_foundation.sql").read_text(encoding="utf-8"))
preview_upgrade_db.executemany(
    """INSERT INTO users (id, role, email, first_name, last_name, password_hash)
       VALUES (?, ?, ?, ?, ?, ?)""",
    [
        ("test-manager-001", "gerante", "gerante.belybuz@example.invalid", "Demo", "Gerante", "TEST_ONLY_NOT_AUTHENTICATABLE"),
        ("test-provider-001", "intervenant", "intervenant.belybuz@example.invalid", "Demo", "Intervenant", "TEST_ONLY_NOT_AUTHENTICATABLE"),
        ("test-manager-b", "gerante", "gerante-b@example.invalid", "Other", "Gerante", "TEST_ONLY_NOT_AUTHENTICATABLE"),
    ],
)
preview_upgrade_db.executemany(
    """INSERT INTO organizations (id, display_name, country_code, status, created_by_user_id)
       VALUES (?, ?, 'FR', 'active', ?)""",
    [
        ("test-org-a", "BELYBUZ Démo A", "test-manager-001"),
        ("test-org-b", "BELYBUZ Démo B", "test-manager-b"),
    ],
)
preview_upgrade_db.executemany(
    """INSERT INTO organization_memberships
       (id, organization_id, user_id, role, status, invited_by_user_id, activated_at)
       VALUES (?, ?, ?, ?, 'active', ?, CURRENT_TIMESTAMP)""",
    [
        ("test-membership-manager", "test-org-a", "test-manager-001", "MANAGER", "test-manager-001"),
        ("test-membership-provider", "test-org-a", "test-provider-001", "PROVIDER", "test-manager-001"),
        ("test-membership-manager-b", "test-org-b", "test-manager-b", "MANAGER", "test-manager-b"),
    ],
)
for name in EXPECTED[24:]:
    preview_upgrade_db.executescript((MIGRATIONS / name).read_text(encoding="utf-8"))

def active_orgs_for(user_id):
    return preview_upgrade_db.execute(
        """SELECT o.id, m.role FROM organization_memberships m
           JOIN organizations o ON o.id = m.organization_id
           WHERE m.user_id = ? AND UPPER(m.status) = 'ACTIVE'
             AND UPPER(o.status) = 'ACTIVE' ORDER BY o.id""",
        (user_id,),
    ).fetchall()

assert active_orgs_for("test-manager-001") == [("test-org-a", "MANAGER")]
assert active_orgs_for("test-provider-001") == [("test-org-a", "PROVIDER")]
assert active_orgs_for("test-manager-b") == [("test-org-b", "MANAGER")]
assert preview_upgrade_db.execute(
    "SELECT id FROM organizations WHERE id='test-org-b' AND created_by_user_id='test-manager-001'"
).fetchall() == [], "Demo manager A must not claim organization B."
assert not preview_upgrade_db.execute("PRAGMA foreign_key_check").fetchall()
assert preview_upgrade_db.execute("PRAGMA integrity_check").fetchone()[0] == "ok"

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
    """INSERT INTO organizations (id, display_name, country_code, status, created_by_user_id)
       VALUES (?, ?, 'FR', 'active', ?)""",
    [
        ("org-a", "Organization A", "user-a"),
        ("org-b", "Organization B", "user-b"),
    ],
)
db.executemany(
    """INSERT INTO organization_memberships (id, organization_id, user_id, role, status)
       VALUES (?, ?, ?, 'OWNER', 'active')""",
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

print(f"PASS: all {len(EXPECTED)} canonical Preview migrations apply from an empty D1 database; resource-link table/indexes present; {len(TENANT_SCOPED_TABLES)} nullable tenant FKs/indexes verified; synthetic A/B read/write isolation + foreign_key_check=0.")


# Preview compatibility: the live Preview database already has a legacy 0023
# organization foundation with display_name/lowercase statuses. Do not rebuild it
# or replay its migration under a different filename. The candidate 0023 must be
# harmless when run against that schema; 0024/0025 then add nullable tenant scope.
legacy_preview_db = sqlite3.connect(":memory:")
legacy_preview_db.execute("PRAGMA foreign_keys = ON")
for name in EXPECTED[:23]:  # 0000 through 0022, before either 0023 variant
    legacy_preview_db.executescript((MIGRATIONS / name).read_text(encoding="utf-8"))

legacy_preview_db.executescript("""
CREATE TABLE organizations (
  id TEXT PRIMARY KEY,
  legal_name TEXT,
  display_name TEXT NOT NULL,
  country_code TEXT NOT NULL DEFAULT 'FR' CHECK (length(country_code) = 2),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','closed')),
  created_by_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by_user_id) REFERENCES users(id)
);
CREATE TABLE organization_memberships (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('OWNER','MANAGER','FINANCE','SUPPORT','CLIENT','PROVIDER')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('invited','active','suspended','revoked')),
  invited_by_user_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  activated_at TEXT,
  revoked_at TEXT,
  UNIQUE (organization_id, user_id),
  FOREIGN KEY (organization_id) REFERENCES organizations(id),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (invited_by_user_id) REFERENCES users(id)
);
CREATE INDEX idx_organizations_status ON organizations(status, created_at);
CREATE INDEX idx_org_memberships_user_status ON organization_memberships(user_id, status, organization_id);
CREATE INDEX idx_org_memberships_org_status_role ON organization_memberships(organization_id, status, role, user_id);
""")
legacy_preview_db.execute(
    "INSERT INTO users (id, role, email, first_name, last_name, password_hash) VALUES (?, ?, ?, ?, ?, ?)",
    ("legacy-manager", "gerante", "legacy-manager@example.invalid", "Test", "Manager", "test-only-hash")
)
legacy_preview_db.execute(
    "INSERT INTO organizations (id, display_name, created_by_user_id) VALUES (?, ?, ?)",
    ("legacy-org", "Legacy Test Organization", "legacy-manager")
)
legacy_preview_db.execute(
    "INSERT INTO organization_memberships (id, organization_id, user_id, role, status) VALUES (?, ?, ?, 'OWNER', 'active')",
    ("legacy-membership", "legacy-org", "legacy-manager")
)

# Preview already contains this table outside the old 26-entry migration ledger.
# Seed two synthetic links to prove the new idempotent migration preserves rows.
legacy_preview_db.executescript("""
CREATE TABLE organization_resource_links (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  resource_type TEXT NOT NULL CHECK (resource_type IN ('business_profile','client','intervenant','mission')),
  resource_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','revoked')),
  linked_by_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at TEXT,
  UNIQUE (organization_id, resource_type, resource_id),
  FOREIGN KEY (organization_id) REFERENCES organizations(id),
  FOREIGN KEY (linked_by_user_id) REFERENCES users(id)
);
CREATE INDEX idx_org_resource_links_org
  ON organization_resource_links(organization_id, resource_type, status, resource_id);
CREATE INDEX idx_org_resource_links_resource
  ON organization_resource_links(resource_type, resource_id, status, organization_id);
""")
legacy_preview_db.executemany(
    "INSERT INTO organization_resource_links (id, organization_id, resource_type, resource_id, linked_by_user_id) VALUES (?, ?, ?, ?, ?)",
    [
        ("link-client", "legacy-org", "client", "legacy-client", "legacy-manager"),
        ("link-provider", "legacy-org", "intervenant", "legacy-provider", "legacy-manager"),
    ]
)
# This migration is intentionally exercised against the already-existing legacy
# tables. CREATE TABLE IF NOT EXISTS must preserve their schema and rows.
legacy_preview_db.executescript((MIGRATIONS / "0023_organization_membership_foundation.sql").read_text(encoding="utf-8"))
legacy_org_columns = {row[1] for row in legacy_preview_db.execute('PRAGMA table_info("organizations")')}
legacy_membership_columns = {row[1] for row in legacy_preview_db.execute('PRAGMA table_info("organization_memberships")')}
assert "display_name" in legacy_org_columns and "name" not in legacy_org_columns
assert "slug" not in legacy_org_columns and "creation_key" not in legacy_org_columns
assert "invited_by_user_id" in legacy_membership_columns
assert legacy_preview_db.execute("SELECT display_name FROM organizations WHERE id='legacy-org'").fetchone()[0] == "Legacy Test Organization"
assert legacy_preview_db.execute("SELECT status FROM organization_memberships WHERE id='legacy-membership'").fetchone()[0] == "active"
legacy_preview_db.executescript((MIGRATIONS / "0024_nullable_tenant_scope_columns.sql").read_text(encoding="utf-8"))
legacy_preview_db.executescript((MIGRATIONS / "0025_payment_tenant_scope.sql").read_text(encoding="utf-8"))
legacy_preview_db.executescript((MIGRATIONS / "0026_organization_resource_links.sql").read_text(encoding="utf-8"))
assert legacy_preview_db.execute("SELECT COUNT(*) FROM organization_resource_links").fetchone()[0] == 2
assert {
    row[0] for row in legacy_preview_db.execute("SELECT name FROM sqlite_master WHERE type='index'")
} >= {"idx_org_resource_links_org", "idx_org_resource_links_resource", "idx_organizations_status"}
assert legacy_preview_db.execute("SELECT display_name FROM organizations WHERE id='legacy-org'").fetchone()[0] == "Legacy Test Organization"
assert legacy_preview_db.execute("SELECT status FROM organization_memberships WHERE id='legacy-membership'").fetchone()[0] == "active"
assert legacy_preview_db.execute("SELECT COUNT(*) FROM organization_creation_requests").fetchone()[0] == 0
assert not legacy_preview_db.execute("PRAGMA foreign_key_check").fetchall()
for table in TENANT_SCOPED_TABLES:
    columns = {row[1]: row for row in legacy_preview_db.execute(f'PRAGMA table_info("{table}")')}
    assert "tenant_id" in columns, f"legacy Preview {table} missing tenant_id"
    assert columns["tenant_id"][3] == 0, f"legacy Preview {table}.tenant_id must remain nullable"

print("PASS: legacy Preview 0023 schema preserved; 0024/0025 tenant scope verified; 0026 preserves both existing organization-resource links and their indexes.")


# BELYBUZ home-services SQL enforcement: one active assignment per request,
# tenant-bound provider membership, and acceptance only with current verified checks.
db.execute(
    "INSERT INTO users (id, role, email, first_name, last_name, password_hash) VALUES (?, 'intervenant', ?, 'Provider', 'One', 'TEST_ONLY_NOT_AUTHENTICATABLE')",
    ("provider-home-001", "provider-home@example.invalid"),
)
db.execute(
    "INSERT INTO organization_memberships (id, organization_id, user_id, role, status) VALUES (?, 'org-a', ?, 'PROVIDER', 'active')",
    ("membership-provider-home", "provider-home-001"),
)
db.execute(
    "INSERT INTO users (id, role, email, first_name, last_name, password_hash) VALUES (?, 'client', ?, 'Client', 'One', 'TEST_ONLY_NOT_AUTHENTICATABLE')",
    ("client-home-001", "client-home@example.invalid"),
)
db.execute(
    "INSERT INTO organization_memberships (id, organization_id, user_id, role, status) VALUES (?, 'org-a', ?, 'CLIENT', 'active')",
    ("membership-client-home", "client-home-001"),
)
db.execute(
    """INSERT INTO home_service_requests
       (id, organization_id, client_user_id, service_code, idempotency_key)
       VALUES ('hs-req-001', 'org-a', 'client-home-001', 'HOME_CLEAN', 'hs-idem-001')"""
)
db.execute("UPDATE home_service_requests SET safety_review_status='CLEARED', safety_reviewed_by_user_id='user-a' WHERE id='hs-req-001'")
assert db.execute("SELECT COUNT(*) FROM home_service_events WHERE request_id='hs-req-001' AND event_type='SAFETY_REVIEW_CLEARED'").fetchone()[0] == 1
db.execute("UPDATE home_service_requests SET status='QUALIFYING' WHERE id='hs-req-001'")
db.execute(
    """INSERT INTO home_service_quotes
       (id, organization_id, request_id, version, total_amount_minor, provider_amount_minor, platform_fee_minor, reviewed_by_user_id, valid_until)
       VALUES ('hs-quote-001', 'org-a', 'hs-req-001', 1, 10000, 8000, 2000, 'user-a', '2099-01-01T00:00:00Z')"""
)
db.execute("UPDATE home_service_quotes SET status='ISSUED' WHERE id='hs-quote-001'")
assert db.execute("SELECT COUNT(*) FROM home_service_events WHERE request_id='hs-req-001' AND event_type='QUOTE_ISSUED'").fetchone()[0] == 1
db.execute("UPDATE home_service_requests SET status='QUOTED' WHERE id='hs-req-001'")
db.execute("UPDATE home_service_quotes SET status='ACCEPTED', accepted_by_user_id='client-home-001' WHERE id='hs-quote-001'")
assert db.execute("SELECT COUNT(*) FROM home_service_events WHERE request_id='hs-req-001' AND event_type='QUOTE_ACCEPTED'").fetchone()[0] == 1
db.execute("UPDATE home_service_requests SET status='ACCEPTED' WHERE id='hs-req-001'")
# A PASS qualification is append-only and may be inserted only after its exact
# provider-check evidence intent and object have completed the verified scan lifecycle.
verified_provider_evidence = {}
for check_type, scope in [
    ("SKILL", "HOME_CLEAN"),
    ("INSURANCE", "*"),
    ("IDENTITY", "*"),
]:
    intent_id = f"intent-provider-{check_type.lower()}"
    object_id = f"object-provider-{check_type.lower()}"
    object_key = f"quarantine/org-a/{intent_id}/opaque"
    digest = ({"SKILL": "c", "INSURANCE": "d", "IDENTITY": "e"}[check_type]) * 64
    db.execute(
        """INSERT INTO home_service_evidence_intents
           (id,organization_id,request_id,subject_type,provider_user_id,provider_check_type,
            evidence_type,declared_mime,max_bytes,expected_sha256,upload_token_hash,
            expires_at,created_by_user_id)
           VALUES (?,'org-a','hs-req-001','PROVIDER_CHECK','provider-home-001',?,
                   ?,'application/pdf',1024,?,?, '2099-01-01T00:00:00Z','user-a')""",
        (intent_id, check_type, check_type, digest, check_type.lower().ljust(43, "x")[:43]),
    )
    db.execute(
        """INSERT INTO home_service_evidence_objects
           (id,organization_id,intent_id,object_key,byte_size,declared_mime)
           VALUES (?,'org-a',?,?,100,'application/pdf')""",
        (object_id, intent_id, object_key),
    )
    db.execute("UPDATE home_service_evidence_intents SET status='UPLOADED',updated_by_user_id='user-a' WHERE id=?", (intent_id,))
    db.execute("UPDATE home_service_evidence_objects SET status='SCANNING' WHERE id=?", (object_id,))
    db.execute("UPDATE home_service_evidence_intents SET status='SCANNING',updated_by_user_id='user-a' WHERE id=?", (intent_id,))
    db.execute(
        """UPDATE home_service_evidence_objects
           SET status='VERIFIED',scan_status='CLEAN',scanner_name='test-scanner',
               scanner_version='test-1',scanner_engine_version='test-engine-1',scanner_signature_version='test-signatures-1',scanner_signature_updated_at=CURRENT_TIMESTAMP,scanner_attestation_sha256='ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',scanned_at=CURRENT_TIMESTAMP,
               detected_mime='application/pdf',sha256=?
           WHERE id=?""",
        (digest, object_id),
    )
    db.execute("UPDATE home_service_evidence_intents SET status='VERIFIED',updated_by_user_id='user-a' WHERE id=?", (intent_id,))
    verified_provider_evidence[check_type] = object_key

try:
    db.execute(
        """INSERT INTO home_service_provider_checks
           (id,organization_id,provider_user_id,check_type,scope_code,outcome,
            evidence_object_key,checked_at,expires_at,reviewed_by_user_id)
           VALUES ('check-unverified','org-a','provider-home-001','SKILL','HOME_CLEAN','PASS',
                   'private/not-verified','2026-12-01T00:00:00Z','2099-12-01T00:00:00Z','user-a')"""
    )
    raise AssertionError("A provider PASS cannot reference an unverified evidence key.")
except sqlite3.IntegrityError:
    pass

for check_type, scope, outcome in [
    ("SKILL", "HOME_CLEAN", "PASS"),
    ("INSURANCE", "*", "PASS"),
    ("IDENTITY", "*", "PASS"),
    ("RIGHT_TO_WORK", "*", "NOT_APPLICABLE"),
]:
    db.execute(
        """INSERT INTO home_service_provider_checks
           (id, organization_id, provider_user_id, check_type, scope_code, outcome,
            evidence_object_key, checked_at, expires_at, reviewed_by_user_id)
           VALUES (?, 'org-a', 'provider-home-001', ?, ?, ?, ?,
                   '2026-12-01T00:00:00Z', '2099-12-01T00:00:00Z', 'user-a')""",
        (f"check-{check_type.lower()}", check_type, scope, outcome,
         verified_provider_evidence.get(check_type)),
    )
assert db.execute("SELECT COUNT(*) FROM home_service_provider_check_events WHERE organization_id='org-a' AND provider_user_id='provider-home-001' AND event_type='PROVIDER_CHECK_RECORDED'").fetchone()[0] == 4
for check_type in ("SKILL", "INSURANCE", "IDENTITY"):
    intent_id = f"intent-provider-{check_type.lower()}"
    assert db.execute("SELECT status FROM home_service_evidence_intents WHERE id=?", (intent_id,)).fetchone()[0] == "CONSUMED"
try:
    db.execute(
        """INSERT INTO home_service_provider_checks
           (id,organization_id,provider_user_id,check_type,scope_code,outcome,
            evidence_object_key,checked_at,expires_at,reviewed_by_user_id)
           VALUES ('check-skill-replay','org-a','provider-home-001','SKILL','HOME_CLEAN','PASS',
                   ?,'2026-12-01T00:00:00Z','2099-12-01T00:00:00Z','user-a')""",
        (verified_provider_evidence["SKILL"],),
    )
    raise AssertionError("A verified evidence intent must be consumed after its provider check is recorded.")
except sqlite3.IntegrityError:
    pass
try:
    db.execute("UPDATE home_service_provider_check_events SET event_type='TAMPERED'")
    raise AssertionError("Provider-check audit events must be append-only.")
except sqlite3.IntegrityError:
    pass
db.execute(
    """INSERT INTO home_service_assignments
       (id, organization_id, request_id, quote_id, provider_user_id, status)
       VALUES ('hs-assignment-001', 'org-a', 'hs-req-001', 'hs-quote-001', 'provider-home-001', 'PROPOSED')"""
)
try:
    db.execute(
        """INSERT INTO home_service_assignments
           (id, organization_id, request_id, quote_id, provider_user_id, status)
           VALUES ('hs-assignment-002', 'org-a', 'hs-req-001', 'hs-quote-001', 'provider-home-001', 'PROPOSED')"""
    )
    raise AssertionError("A second active assignment for the same request must be rejected.")
except sqlite3.IntegrityError:
    pass
db.execute(
    "UPDATE home_service_assignments SET status='ACCEPTED', accepted_at=CURRENT_TIMESTAMP WHERE id='hs-assignment-001'"
)
db.execute("UPDATE home_service_requests SET status='SCHEDULED' WHERE id='hs-req-001'")
assert db.execute("SELECT status FROM home_service_assignments WHERE id='hs-assignment-001'").fetchone()[0] == "ACCEPTED"
assert db.execute("SELECT status FROM home_service_requests WHERE id='hs-req-001'").fetchone()[0] == "SCHEDULED"
print("PASS: BELYBUZ request/quote/provider-check/assignment SQL gates; duplicate active assignment rejected; fully verified provider accepted.")

# Visit SQL guards: overlap prevention and legal status progression.
db.execute(
    """INSERT INTO home_service_visits
       (id, organization_id, request_id, assignment_id, scheduled_start_at, scheduled_end_at, status)
       VALUES ('hs-visit-001', 'org-a', 'hs-req-001', 'hs-assignment-001',
               '2099-01-01T10:00:00.000Z', '2099-01-01T11:00:00.000Z', 'SCHEDULED')"""
)

# A second request in the same tenant proves that resource binding is stricter than tenant binding.
db.execute(
    """INSERT INTO home_service_requests
       (id, organization_id, client_user_id, service_code, idempotency_key)
       VALUES ('hs-req-002', 'org-a', 'client-home-001', 'HOME_CLEAN', 'hs-idem-002')"""
)
# Secure evidence lifecycle: intent -> private quarantine -> scanner CLEAN -> verified.
db.execute(
    """INSERT INTO home_service_evidence_intents
       (id,organization_id,request_id,subject_type,visit_id,evidence_type,declared_mime,
        max_bytes,expected_sha256,upload_token_hash,consent_required,expires_at,created_by_user_id)
       VALUES ('intent-visit-before','org-a','hs-req-001','VISIT','hs-visit-001','BEFORE',
               'image/jpeg',5242880,?, ?,1,'2099-01-01T00:00:00Z','client-home-001')""",
    ("b" * 64,"a" * 43),
)
# Same-tenant resources must still belong to the exact request and provider check.
try:
    db.execute(
        """INSERT INTO home_service_evidence_intents
           (id,organization_id,request_id,subject_type,visit_id,evidence_type,declared_mime,
            max_bytes,upload_token_hash,expires_at,created_by_user_id)
           VALUES ('intent-wrong-visit-request','org-a','hs-req-002','VISIT','hs-visit-001','BEFORE',
                   'image/jpeg',1024,?,'2099-01-01T00:00:00Z','client-home-001')""",
        ("f" * 43,),
    )
    raise AssertionError("A visit from another request in the same tenant must not be attached.")
except sqlite3.IntegrityError:
    pass

try:
    db.execute(
        """INSERT INTO home_service_evidence_intents
           (id,organization_id,request_id,subject_type,provider_user_id,provider_check_type,
            evidence_type,declared_mime,max_bytes,upload_token_hash,expires_at,created_by_user_id)
           VALUES ('intent-non-provider-check','org-a','hs-req-001','PROVIDER_CHECK','client-home-001',
                   'SKILL','SKILL','application/pdf',1024,?,'2099-01-01T00:00:00Z','user-a')""",
        ("g" * 43,),
    )
    raise AssertionError("A client membership cannot submit provider qualification evidence.")
except sqlite3.IntegrityError:
    pass
try:
    db.execute(
        """INSERT INTO home_service_evidence_intents
           (id,organization_id,request_id,subject_type,visit_id,evidence_type,declared_mime,
            max_bytes,upload_token_hash,expires_at,created_by_user_id)
           VALUES ('intent-duplicate-token','org-a','hs-req-001','VISIT','hs-visit-001','BEFORE',
                   'image/jpeg',1024,?,'2099-01-01T00:00:00Z','client-home-001')""",
        ("a" * 43,),
    )
    raise AssertionError("Upload token hashes must be unique and replay resistant.")
except sqlite3.IntegrityError:
    pass
# Expired intents, MIME substitution and size overruns cannot enter quarantine.
for intent_id, token_hash, expires_at, max_bytes in [
    ("intent-expired","c"*43,"2000-01-01T00:00:00Z",1024),
    ("intent-size-limit","d"*43,"2099-01-01T00:00:00Z",1024),
    ("intent-mime-limit","e"*43,"2099-01-01T00:00:00Z",1024),
]:
    db.execute(
        """INSERT INTO home_service_evidence_intents
           (id,organization_id,request_id,subject_type,visit_id,evidence_type,declared_mime,
            max_bytes,upload_token_hash,expires_at,created_by_user_id)
           VALUES (?,'org-a','hs-req-001','VISIT','hs-visit-001','BEFORE','image/jpeg',?,?,?,'client-home-001')""",
        (intent_id,max_bytes,token_hash,expires_at),
    )
for intent_id, object_id, key, size, mime in [
    ("intent-expired","object-expired","quarantine/org-a/intent-expired/file",100,"image/jpeg"),
    ("intent-size-limit","object-too-large","quarantine/org-a/intent-size-limit/file",1025,"image/jpeg"),
    ("intent-mime-limit","object-wrong-mime","quarantine/org-a/intent-mime-limit/file",100,"image/png"),
]:
    try:
        db.execute(
            """INSERT INTO home_service_evidence_objects
               (id,organization_id,intent_id,object_key,byte_size,declared_mime)
               VALUES (?,'org-a',?,?,?,?)""",
            (object_id,intent_id,key,size,mime),
        )
        raise AssertionError(f"{intent_id} must not admit an invalid object.")
    except sqlite3.IntegrityError:
        pass

try:
    db.execute("UPDATE home_service_evidence_intents SET status='UPLOADED',updated_by_user_id='user-a' WHERE id='intent-visit-before'")
    raise AssertionError("An upload intent cannot advance without a quarantined object.")
except sqlite3.IntegrityError:
    pass
db.execute(
    """INSERT INTO home_service_evidence_objects
       (id,organization_id,intent_id,object_key,byte_size,declared_mime)
       VALUES ('evidence-object-before','org-a','intent-visit-before',
               'quarantine/org-a/intent-visit-before/opaque-random-key',1024,'image/jpeg')"""
)
try:
    db.execute("UPDATE home_service_evidence_objects SET status='SCANNING' WHERE id='evidence-object-before'")
    raise AssertionError("An object cannot enter scanning before its intent is marked UPLOADED.")
except sqlite3.IntegrityError:
    pass
db.execute("UPDATE home_service_evidence_intents SET status='UPLOADED',updated_by_user_id='user-a' WHERE id='intent-visit-before'")
db.execute("UPDATE home_service_evidence_objects SET status='SCANNING' WHERE id='evidence-object-before'")
try:
    db.execute(
        """UPDATE home_service_evidence_objects
           SET status='VERIFIED',scan_status='CLEAN',scanner_name='test-scanner',
               scanner_version='test-1',scanner_engine_version='test-engine-1',scanner_signature_version='test-signatures-1',scanner_signature_updated_at=CURRENT_TIMESTAMP,scanner_attestation_sha256='ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',scanned_at=CURRENT_TIMESTAMP,
               detected_mime='image/jpeg',sha256=?
           WHERE id='evidence-object-before'""",
        ("b" * 64,),
    )
    raise AssertionError("An object cannot be VERIFIED before its intent enters SCANNING.")
except sqlite3.IntegrityError:
    pass
db.execute("UPDATE home_service_evidence_intents SET status='SCANNING',updated_by_user_id='user-a' WHERE id='intent-visit-before'")
try:
    db.execute("UPDATE home_service_evidence_objects SET status='VERIFIED' WHERE id='evidence-object-before'")
    raise AssertionError("A quarantined file cannot be verified without a clean scanner result.")
except sqlite3.IntegrityError:
    pass
try:
    db.execute(
        """UPDATE home_service_evidence_objects
           SET status='VERIFIED',scan_status='CLEAN',scanner_name='test-scanner',
               scanner_version='test-1',scanner_engine_version='test-engine-1',scanner_signature_version='test-signatures-1',scanner_signature_updated_at=CURRENT_TIMESTAMP,scanner_attestation_sha256='ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',scanned_at=CURRENT_TIMESTAMP,
               detected_mime='image/jpeg',sha256=?
           WHERE id='evidence-object-before'""",
        ("c" * 64,),
    )
    raise AssertionError("A checksum mismatch against the upload intent must block verification.")
except sqlite3.IntegrityError:
    pass
db.execute(
    """UPDATE home_service_evidence_objects
       SET status='VERIFIED',scan_status='CLEAN',scanner_name='test-scanner',
           scanner_version='test-1',scanner_engine_version='test-engine-1',scanner_signature_version='test-signatures-1',scanner_signature_updated_at=CURRENT_TIMESTAMP,scanner_attestation_sha256='ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',scanned_at=CURRENT_TIMESTAMP,
           detected_mime='image/jpeg',sha256=?
       WHERE id='evidence-object-before'""",
    ("b" * 64,),
)
try:
    db.execute("UPDATE home_service_evidence_intents SET status='VERIFIED',updated_by_user_id='user-a' WHERE id='intent-visit-before'")
    raise AssertionError("Consent-required evidence cannot be verified without recorded consent.")
except sqlite3.IntegrityError:
    pass
# Only the active CLIENT who owns the request may record consent.
try:
    db.execute(
        """UPDATE home_service_evidence_intents
           SET consent_recorded_at=CURRENT_TIMESTAMP,consent_recorded_by_user_id='user-a'
           WHERE id='intent-visit-before'"""
    )
    raise AssertionError("A manager/provider cannot manufacture client consent.")
except sqlite3.IntegrityError:
    pass
db.execute(
    """UPDATE home_service_evidence_intents
       SET consent_recorded_at=CURRENT_TIMESTAMP,consent_recorded_by_user_id='client-home-001',
           updated_by_user_id='client-home-001'
       WHERE id='intent-visit-before'"""
)
db.execute("UPDATE home_service_evidence_intents SET status='VERIFIED',updated_by_user_id='user-a' WHERE id='intent-visit-before'")
assert db.execute("SELECT status FROM home_service_evidence_intents WHERE id='intent-visit-before'").fetchone()[0] == "VERIFIED"
assert db.execute("SELECT status,scan_status FROM home_service_evidence_objects WHERE id='evidence-object-before'").fetchone() == ("VERIFIED","CLEAN")
# Once verified, scanner provenance and integrity metadata are immutable.
for statement, label in [
    ("UPDATE home_service_evidence_objects SET sha256='" + ("c" * 64) + "' WHERE id='evidence-object-before'",
     "Verified checksum must not be replaceable."),
    ("UPDATE home_service_evidence_objects SET scanner_attestation_sha256='" + ("e" * 64) + "' WHERE id='evidence-object-before'",
     "Scanner attestation digest must not be replaceable."),
    ("UPDATE home_service_evidence_objects SET scanner_signature_version='forged-db' WHERE id='evidence-object-before'",
     "Scanner signature database version must not be replaceable."),
    ("UPDATE home_service_evidence_objects SET scan_status='MALICIOUS' WHERE id='evidence-object-before'",
     "Verified CLEAN verdict must not be mutable."),
]:
    try:
        db.execute(statement)
        raise AssertionError(label)
    except sqlite3.IntegrityError:
        pass
# Consent must be immutable even when an attacker tries to null out either field.
for statement, label in [
    ("UPDATE home_service_evidence_intents SET consent_recorded_at=NULL WHERE id='intent-visit-before'",
     "Recorded consent timestamp must not be nullified."),
    ("UPDATE home_service_evidence_intents SET consent_recorded_by_user_id=NULL WHERE id='intent-visit-before'",
     "Recorded consent actor must not be nullified."),
    ("UPDATE home_service_evidence_intents SET consent_recorded_at='2099-01-02T00:00:00Z' WHERE id='intent-visit-before'",
     "Recorded consent timestamp must not be replaced."),
    ("UPDATE home_service_evidence_intents SET consent_recorded_by_user_id='user-a' WHERE id='intent-visit-before'",
     "Recorded consent actor must not be replaced."),
]:
    try:
        db.execute(statement)
        raise AssertionError(label)
    except sqlite3.IntegrityError:
        pass
try:
    db.execute("UPDATE home_service_evidence_objects SET object_key='quarantine/org-b/forged/key' WHERE id='evidence-object-before'")
    raise AssertionError("Object identity and tenant binding must be immutable.")
except sqlite3.IntegrityError:
    pass
try:
    db.execute("UPDATE home_service_evidence_audit_events SET event_type='SCAN_REJECTED' WHERE intent_id='intent-visit-before'")
    raise AssertionError("Evidence audit events must be append-only.")
except sqlite3.IntegrityError:
    pass
audit_types={row[0] for row in db.execute("SELECT event_type FROM home_service_evidence_audit_events WHERE intent_id='intent-visit-before'")}
assert {"INTENT_CREATED","OBJECT_QUARANTINED","SCAN_STARTED","SCAN_CLEAN","CONSENT_RECORDED","INTENT_STATE_CHANGED"} <= audit_types
try:
    db.execute(
        """INSERT INTO home_service_evidence_objects
           (id,organization_id,intent_id,object_key,byte_size,declared_mime)
           VALUES ('evidence-cross-tenant','org-b','intent-visit-before',
                   'quarantine/org-b/intent-visit-before/forged',100,'image/jpeg')"""
    )
    raise AssertionError("Evidence object cannot cross tenant intent boundaries.")
except sqlite3.IntegrityError:
    pass
print("PASS: private evidence intent, tenant binding, consent, quarantine, clean scan, immutable audit and verification guards.")
try:
    db.execute(
        """INSERT INTO home_service_visits
           (id, organization_id, request_id, assignment_id, scheduled_start_at, scheduled_end_at, status)
           VALUES ('hs-visit-overlap', 'org-a', 'hs-req-001', 'hs-assignment-001',
                   '2099-01-01T10:30:00.000Z', '2099-01-01T11:30:00.000Z', 'SCHEDULED')"""
    )
    raise AssertionError("Overlapping visits for the same provider must be rejected.")
except sqlite3.IntegrityError:
    pass
db.execute(
    """INSERT INTO home_service_evidence
       (id, organization_id, request_id, visit_id, submitted_by_user_id, evidence_type, object_key, consent_recorded_at)
       VALUES ('hs-evidence-client-confirmation', 'org-a', 'hs-req-001', 'hs-visit-001',
               'client-home-001', 'CLIENT_CONFIRMATION', 'private/client-confirmation', CURRENT_TIMESTAMP)"""
)
db.execute(
    """INSERT INTO home_service_evidence
       (id, organization_id, request_id, visit_id, submitted_by_user_id, evidence_type, object_key)
       VALUES ('hs-evidence-provider-note', 'org-a', 'hs-req-001', 'hs-visit-001',
               'provider-home-001', 'PROVIDER_NOTE', 'private/provider-note')"""
)
for actor, evidence_type in [('provider-home-001', 'CLIENT_CONFIRMATION'), ('client-home-001', 'PROVIDER_NOTE')]:
    try:
        db.execute(
            """INSERT INTO home_service_evidence
               (id, organization_id, request_id, visit_id, submitted_by_user_id, evidence_type, object_key)
               VALUES (?, 'org-a', 'hs-req-001', 'hs-visit-001', ?, ?, 'private/invalid-actor')""",
            (f"invalid-evidence-{actor}-{evidence_type}", actor, evidence_type),
        )
        raise AssertionError(f"{evidence_type} must be submitted by its matching actor.")
    except sqlite3.IntegrityError:
        pass
print("PASS: client confirmations and provider notes enforce actor identity.")
db.execute("UPDATE home_service_visits SET status='PROVIDER_ON_SITE' WHERE id='hs-visit-001'")
db.execute("UPDATE home_service_visits SET status='IN_PROGRESS', started_at=CURRENT_TIMESTAMP WHERE id='hs-visit-001'")
db.execute("UPDATE home_service_requests SET status='IN_PROGRESS' WHERE id='hs-req-001'")
db.execute("UPDATE home_service_visits SET status='COMPLETED', completed_at=CURRENT_TIMESTAMP WHERE id='hs-visit-001'")
db.execute("UPDATE home_service_requests SET status='COMPLETED' WHERE id='hs-req-001'")
try:
    db.execute("UPDATE home_service_visits SET status='SCHEDULED' WHERE id='hs-visit-001'")
    raise AssertionError("Completed visits must not return to scheduled.")
except sqlite3.IntegrityError:
    pass
assert db.execute("SELECT status FROM home_service_visits WHERE id='hs-visit-001'").fetchone()[0] == "COMPLETED"
print("PASS: provider visit overlap and status-transition SQL guards.")

# Private evidence lifecycle: a raw object key is not enough to become verified.
# Reuse the tenant-bound request/provider fixtures and the accepted visit created below.
# Dispute SQL lifecycle: one open/investigating dispute per request and no reopening.
db.execute(
    """INSERT INTO home_service_disputes
       (id, organization_id, request_id, opened_by_user_id, category, status)
       VALUES ('hs-dispute-001', 'org-a', 'hs-req-001', 'user-a', 'QUALITY', 'OPEN')"""
)
try:
    db.execute(
        """INSERT INTO home_service_evidence_intents
           (id,organization_id,request_id,subject_type,dispute_id,evidence_type,declared_mime,
            max_bytes,upload_token_hash,expires_at,created_by_user_id)
           VALUES ('intent-wrong-dispute-request','org-a','hs-req-002','DISPUTE_DESCRIPTION','hs-dispute-001',
                   'DISPUTE_DESCRIPTION','application/pdf',1024,?,'2099-01-01T00:00:00Z','client-home-001')""",
        ("i" * 43,),
    )
    raise AssertionError("A dispute from another request in the same tenant must not be attached.")
except sqlite3.IntegrityError:
    pass
db.execute("UPDATE home_service_requests SET status='DISPUTED' WHERE id='hs-req-001'")
try:
    db.execute(
        """INSERT INTO home_service_disputes
           (id, organization_id, request_id, opened_by_user_id, category, status)
           VALUES ('hs-dispute-002', 'org-a', 'hs-req-001', 'user-a', 'BILLING', 'OPEN')"""
    )
    raise AssertionError("A request must not have two open disputes.")
except sqlite3.IntegrityError:
    pass
try:
    db.execute("UPDATE home_service_disputes SET status='RESOLVED', resolution_object_key='private/resolution/opaque' WHERE id='hs-dispute-001'")
    raise AssertionError("Disputes must enter INVESTIGATING before RESOLVED.")
except sqlite3.IntegrityError:
    pass
db.execute("UPDATE home_service_disputes SET status='INVESTIGATING' WHERE id='hs-dispute-001'")
db.execute("UPDATE home_service_disputes SET status='RESOLVED', resolution_object_key='private/resolution/opaque' WHERE id='hs-dispute-001'")
db.execute("UPDATE home_service_disputes SET status='CLOSED' WHERE id='hs-dispute-001'")
try:
    db.execute("UPDATE home_service_disputes SET status='OPEN' WHERE id='hs-dispute-001'")
    raise AssertionError("Closed disputes must not be reopened.")
except sqlite3.IntegrityError:
    pass
assert db.execute("SELECT status FROM home_service_disputes WHERE id='hs-dispute-001'").fetchone()[0] == "CLOSED"
print("PASS: BELYBUZ dispute uniqueness and human resolution transitions.")


# Transition dependency and audit idempotency regression checks.
def expect_integrity_failure(statement, params=(), label="guard"):
    try:
        db.execute(statement, params)
    except sqlite3.IntegrityError:
        return
    raise AssertionError(f"{label} must abort instead of committing a partial workflow.")

# A legal QUALIFYING -> QUOTED edge must still have an issued quote.
db.execute(
    """INSERT INTO home_service_requests
       (id, organization_id, client_user_id, service_code, idempotency_key)
       VALUES ('hs-req-guard-001', 'org-a', 'client-home-001', 'HOME_CLEAN', 'hs-idem-guard-001')"""
)
db.execute("UPDATE home_service_requests SET safety_review_status='CLEARED', safety_reviewed_by_user_id='user-a' WHERE id='hs-req-guard-001'")
db.execute("UPDATE home_service_requests SET status='QUALIFYING' WHERE id='hs-req-guard-001'")
expect_integrity_failure(
    "UPDATE home_service_requests SET status='QUOTED' WHERE id='hs-req-guard-001'",
    label="request QUOTED without an issued quote",
)

# The same logical audit event cannot be appended twice. This is essential
# because D1.batch does not treat an UPDATE affecting zero rows as an SQL error.
db.execute(
    """INSERT INTO home_service_events
       (id, organization_id, request_id, actor_user_id, event_type, metadata_json)
       VALUES ('hs-event-assignment-accepted-001', 'org-a', 'hs-req-001', 'user-a',
               'PROVIDER_ASSIGNMENT_ACCEPTED', '{"assignment_id":"hs-assignment-001"}')"""
)
expect_integrity_failure(
    """INSERT INTO home_service_events
       (id, organization_id, request_id, actor_user_id, event_type, metadata_json)
       VALUES ('hs-event-assignment-accepted-duplicate', 'org-a', 'hs-req-001', 'user-a',
               'PROVIDER_ASSIGNMENT_ACCEPTED', '{"assignment_id":"hs-assignment-001"}')""",
    label="duplicate assignment acceptance audit event",
)
db.execute(
    """INSERT INTO home_service_events
       (id, organization_id, request_id, actor_user_id, event_type, metadata_json)
       VALUES ('hs-event-visit-completed-001', 'org-a', 'hs-req-001', 'provider-home-001',
               'VISIT_COMPLETED', '{"visit_id":"hs-visit-001"}')"""
)
expect_integrity_failure(
    """INSERT INTO home_service_events
       (id, organization_id, request_id, actor_user_id, event_type, metadata_json)
       VALUES ('hs-event-visit-completed-duplicate', 'org-a', 'hs-req-001', 'provider-home-001',
               'VISIT_COMPLETED', '{"visit_id":"hs-visit-001"}')""",
    label="duplicate visit completion audit event",
)
db.execute(
    """INSERT INTO home_service_events
       (id, organization_id, request_id, actor_user_id, event_type, metadata_json)
       VALUES ('hs-event-dispute-closed-001', 'org-a', 'hs-req-001', 'user-a',
               'DISPUTE_CLOSED', '{"dispute_id":"hs-dispute-001"}')"""
)
expect_integrity_failure(
    """INSERT INTO home_service_events
       (id, organization_id, request_id, actor_user_id, event_type, metadata_json)
       VALUES ('hs-event-dispute-closed-duplicate', 'org-a', 'hs-req-001', 'user-a',
               'DISPUTE_CLOSED', '{"dispute_id":"hs-dispute-001"}')""",
    label="duplicate dispute closure audit event",
)
print("PASS: dependent request transitions abort on missing state; duplicate transition audit events are rejected.")
