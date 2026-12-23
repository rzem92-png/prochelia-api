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
    "0024_nullable_tenant_scope_columns.sql",
    "0025_payment_tenant_scope.sql",
    "0026_organization_resource_links.sql",
    "0027_nexus_advisory_tasks.sql",
    "0028_auth_account_lifecycle.sql",
    "0029_auth_webauthn_passkeys.sql",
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
    "nexus_advisory_tasks",
    "auth_session_families", "auth_email_challenges", "auth_invitations", "auth_audit_events",\n    "auth_webauthn_challenges", "auth_passkeys",
    "organizations", "organization_memberships",
}
assert required <= tables, f"Canonical migration chain missing tables: {sorted(required-tables)}"

# Account lifecycle schema: secrets are represented only by hashes, and the audit
# ledger is append-only. Runtime delivery/verification is tested separately.
user_columns = {row[1] for row in db.execute('PRAGMA table_info("users")')}
assert {"email_verified_at", "password_changed_at", "must_reset_password", "disabled_at"} <= user_columns
session_columns = {row[1] for row in db.execute('PRAGMA table_info("sessions")')}
assert {"family_id", "last_seen_at", "idle_expires_at", "revoked_at", "revoke_reason", "rotated_from_session_id"} <= session_columns
challenge_columns = {row[1] for row in db.execute('PRAGMA table_info("auth_email_challenges")')}
assert {"code_hash", "token_hash", "expires_at", "consumed_at", "failed_attempts", "max_attempts", "delivery_status"} <= challenge_columns
assert {"idx_auth_session_families_user_active", "idx_sessions_family_active",
        "idx_auth_email_challenges_lookup", "idx_auth_email_challenges_expiry",
        "idx_auth_invitations_pending_email", "idx_auth_invitations_expiry",
        "idx_auth_audit_subject_created", "idx_auth_audit_org_created"} <= {
    row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='index'")
}
try:
    db.execute("INSERT INTO auth_audit_events (id, event_type, outcome) VALUES ('audit-1', 'TEST', 'SUCCESS')")
    db.execute("UPDATE auth_audit_events SET outcome='FAILED' WHERE id='audit-1'")
    raise AssertionError("Auth audit rows must reject updates")
except sqlite3.IntegrityError as exc:
    assert "AUTH_AUDIT_APPEND_ONLY" in str(exc)
try:
    db.execute("DELETE FROM auth_audit_events WHERE id='audit-1'")
    raise AssertionError("Auth audit rows must reject deletes")
except sqlite3.IntegrityError as exc:
    assert "AUTH_AUDIT_APPEND_ONLY" in str(exc)



# Passkey schema stores public credential material and one-time challenges only.
passkey_columns = {row[1] for row in db.execute('PRAGMA table_info("auth_passkeys")')}
assert {"credential_id", "user_id", "public_key", "counter", "transports_json", "device_type", "backed_up", "display_name", "revoked_at"} <= passkey_columns
webauthn_challenge_columns = {row[1] for row in db.execute('PRAGMA table_info("auth_webauthn_challenges")')}
assert {"purpose", "challenge", "expires_at", "consumed_at", "request_ip_hash"} <= webauthn_challenge_columns
assert {"idx_auth_passkeys_user_active", "idx_auth_webauthn_challenges_pending"} <= {
    row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='index'")
}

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
