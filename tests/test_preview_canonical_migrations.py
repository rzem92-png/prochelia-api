import sqlite3
import json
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
    "0027_home_services_canonical_workflow.sql",
    "0028_home_services_private_evidence.sql",
    "0029_home_services_scan_leases.sql",
    "0030_home_services_consent_insert_guard.sql",
    "0031_data_export_jobs.sql",
    "0032_repair_organizations_status_index.sql",
    "0033_user_language_preference.sql",
    "0034_organization_invitation_onboarding.sql",
    "0035_invitation_acceptance_guard_hardening.sql",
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
# Account language defaults to French. The DB validates tag shape while the API
# owns the supported-locale allowlist so adding languages does not require DDL.
db.execute(
    """INSERT INTO users (id, role, email, first_name, last_name, password_hash)
       VALUES ('locale-test', 'client', 'locale-test@example.invalid', 'Locale', 'Test', 'NOT_AUTHENTICATABLE')"""
)
assert db.execute("SELECT preferred_language FROM users WHERE id='locale-test'").fetchone()[0] == "fr"
api_source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
match = re.search(r"const SUPPORTED_ACCOUNT_LANGUAGES = new Set\((\[[\s\S]*?\])\);", api_source)
assert match, "API must define an explicit supported language allowlist"
supported_locales = json.loads(match.group(1))
assert len(supported_locales) >= 100 and len(set(supported_locales)) == len(supported_locales)
assert {"kab", "ary", "zgh", "tzm", "rif", "shi", "wo", "sw", "ha", "yo", "ig", "am"} <= set(supported_locales)
assert "xx" not in supported_locales, "unknown but well-formed locale must remain blocked by the API allowlist"
for locale in supported_locales:
    db.execute("UPDATE users SET preferred_language=? WHERE id='locale-test'", (locale,))
    assert db.execute("SELECT preferred_language FROM users WHERE id='locale-test'").fetchone()[0] == locale
for malformed in ("x", "en_US", "-fr", "fr-", "FR", "a" * 36):
    try:
        db.execute("UPDATE users SET preferred_language=? WHERE id='locale-test'", (malformed,))
        raise AssertionError(f"malformed locale unexpectedly accepted: {malformed}")
    except sqlite3.IntegrityError:
        pass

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
    "organizations", "organization_memberships",
    "home_service_requests", "home_service_quotes", "home_service_provider_checks",
    "home_service_provider_check_events", "home_service_assignments", "home_service_visits",
    "home_service_evidence", "home_service_disputes", "home_service_recurring_plans",
    "home_service_events", "home_service_evidence_intents", "home_service_evidence_objects",
    "home_service_evidence_audit_events",
    "data_export_jobs", "data_export_outbox", "data_export_audit_events",
    "organization_invitations", "organization_invitation_events",
}

assert required <= tables, f"Canonical migration chain missing tables: {sorted(required-tables)}"

user_columns = {row[1] for row in db.execute('PRAGMA table_info("users")')}
assert "adult_confirmed_at" in user_columns
invitation_columns = {row[1] for row in db.execute('PRAGMA table_info("organization_invitations")')}
assert {"id","organization_id","email_normalized","intended_role","token_sha256","status","idempotency_key","invited_by_user_id","accepted_user_id","expires_at","accepted_at","revoked_at"} <= invitation_columns
invitation_indexes = {row[1] for row in db.execute('PRAGMA index_list("organization_invitations")')}
assert {"idx_org_invitations_one_pending_email","idx_org_invitations_status_expiry","idx_org_invitations_inviter_created"} <= invitation_indexes
invitation_event_indexes = {row[1] for row in db.execute('PRAGMA index_list("organization_invitation_events")')}
assert "idx_org_invitation_events_timeline" in invitation_event_indexes
invitation_triggers = {
    row[0] for row in db.execute(
        "SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'trg_org_invitation_%'"
    )
}
assert {
    "trg_org_invitation_authorized_inviter",
    "trg_org_invitation_initial_pending",
    "trg_org_invitation_identity_immutable",
    "trg_org_invitation_terminal",
    "trg_org_invitation_accept_requires_membership",
    "trg_org_invitation_accept_requires_confirmed_linked_profile",
    "trg_org_invitation_email_matches_user",
    "trg_org_invitation_event_actor_scope",
    "trg_org_invitation_events_no_update",
    "trg_org_invitation_events_no_delete",
    "trg_org_invitation_no_delete",
} <= invitation_triggers

acceptance_guard_sql = db.execute(
    "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_org_invitation_accept_requires_membership'"
).fetchone()[0]
assert "invited_by_user_id" in acceptance_guard_sql
assert "role IN ('OWNER','MANAGER')" in acceptance_guard_sql
assert "o.status='active'" in acceptance_guard_sql
assert "julianday(NEW.expires_at)" in acceptance_guard_sql

# Export schema is intentionally inert: migration creates durable state only;
# no queue consumer, object storage, route, or download is activated here.
export_columns = {row[1]: row for row in db.execute('PRAGMA table_info("data_export_jobs")')}
assert {"id","requester_user_id","tenant_id","scope_type","idempotency_key","request_fingerprint","status","artifact_key","artifact_sha256","download_token_hash","expires_at","purge_after"} <= set(export_columns)
export_indexes = {row[1] for row in db.execute('PRAGMA index_list("data_export_jobs")')}
assert {"idx_data_export_jobs_idempotency","idx_data_export_jobs_queue","idx_data_export_jobs_tenant","idx_data_export_jobs_subject","idx_data_export_jobs_expiry"} <= export_indexes
export_triggers = {
    row[0] for row in db.execute(
        "SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'trg_data_export_%'"
    )
}
assert {
    "trg_data_export_outbox_transitions",
    "trg_data_export_job_initial_state",
    "trg_data_export_job_identity_immutable",
    "trg_data_export_job_status_transitions",
    "trg_data_export_job_audit_insert",
    "trg_data_export_job_audit_status",
    "trg_data_export_job_audit_redaction",
    "trg_data_export_audit_no_update",
    "trg_data_export_audit_no_delete",
    "trg_data_export_job_no_delete",
} <= export_triggers

# Minimal synthetic personal export request verifies the atomic outbox/audit
# creation, uniqueness and append-only audit boundary. No real user data exists.
db.execute("""
INSERT INTO data_export_jobs
(id, requester_user_id, scope_type, subject_user_id, idempotency_key,
 request_fingerprint, format, categories_json, expires_at, purge_after)
VALUES ('export-test-1','synthetic-user','PERSONAL','synthetic-user',
        'synthetic-idempotency-key-001',lower(hex(randomblob(32))),
        'JSON','["profile"]','2027-01-01T00:00:00Z','2027-02-01T00:00:00Z')
""")
assert db.execute("SELECT COUNT(*) FROM data_export_outbox WHERE job_id='export-test-1' AND event_type='EXPORT_REQUESTED'").fetchone()[0] == 1
assert db.execute("SELECT COUNT(*) FROM data_export_audit_events WHERE job_id='export-test-1' AND event_type='REQUESTED'").fetchone()[0] == 1
try:
    db.execute("""
    INSERT INTO data_export_jobs
    (id, requester_user_id, scope_type, subject_user_id, idempotency_key,
     request_fingerprint, format, categories_json, expires_at, purge_after)
    VALUES ('export-test-2','synthetic-user','PERSONAL','synthetic-user',
            'synthetic-idempotency-key-001',lower(hex(randomblob(32))),
            'JSON','["profile"]','2027-01-01T00:00:00Z','2027-02-01T00:00:00Z')
    """)
    raise AssertionError("Export idempotency uniqueness must reject a duplicate request.")
except sqlite3.IntegrityError:
    pass
try:
    db.execute("UPDATE data_export_audit_events SET metadata_json='{}' WHERE job_id='export-test-1'")
    raise AssertionError("Export audit events must be append-only.")
except sqlite3.IntegrityError:
    pass
try:
    db.execute("DELETE FROM data_export_jobs WHERE id='export-test-1'")
    raise AssertionError("Export jobs must remain as tombstones so audit/outbox references stay valid.")
except sqlite3.IntegrityError:
    pass


triggers = {
    row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='trigger'")
}
required_evidence_triggers = {
    "trg_home_service_provider_check_pass_requires_verified_evidence",
    "trg_home_service_provider_check_consume_verified_evidence",
    "trg_home_service_evidence_intent_transitions",
    "trg_home_service_evidence_object_transitions",
    "trg_home_service_evidence_object_scanner_attestation_guard",
    "trg_home_service_evidence_object_verification_guard",
    "trg_home_service_evidence_audit_no_update",
    "trg_home_service_evidence_audit_no_delete",
    "trg_home_service_evidence_scan_lease_guard",
    "trg_home_service_evidence_scan_lease_owner",
    "trg_home_service_evidence_scan_lease_audit",
    "trg_home_service_evidence_consent_client_owner_insert",
    "trg_home_service_evidence_consent_audit_insert",
}
assert required_evidence_triggers <= triggers, (
    f"Private evidence schema missing safety triggers: {sorted(required_evidence_triggers-triggers)}"
)

scan_columns = {
    row[1] for row in db.execute("PRAGMA table_info(home_service_evidence_objects)")
}
assert {"scan_lease_token_hash", "scan_lease_expires_at", "scan_attempt_count"} <= scan_columns

lease_trigger_sql = db.execute(
    "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_home_service_evidence_scan_lease_guard'"
).fetchone()[0]
assert "10 minutes" in lease_trigger_sql and "SCANNING" in lease_trigger_sql

lease_owner_sql = db.execute(
    "SELECT sql FROM sqlite_master WHERE type='trigger' AND name='trg_home_service_evidence_scan_lease_owner'"
).fetchone()[0]
assert "OLD.scan_lease_token_hash" in lease_owner_sql and "OLD.scan_attempt_count+1" in lease_owner_sql

intent_table_sql = db.execute(
    "SELECT sql FROM sqlite_master WHERE type='table' AND name='home_service_evidence_intents'"
).fetchone()[0]
assert "evidence_type NOT IN ('BEFORE','AFTER','CLIENT_CONFIRMATION') OR consent_required=1" in intent_table_sql, (
    "Visit evidence must require explicit consent at the database boundary."
)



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

# Invitation schema regression: manager-only creation, email binding, one-time acceptance,
# tenant-scoped audit and append-only records. All actors and addresses are synthetic.
db.execute(
    """INSERT INTO organization_invitations
       (id,organization_id,email_normalized,intended_role,token_sha256,idempotency_key,invited_by_user_id,expires_at)
       VALUES ('invite-client-a','org-a','new-client@example.invalid','CLIENT',?,'invite-idempotency-0001','user-a','2099-01-01T00:00:00Z')""",
    ("a" * 43,),
)
db.execute(
    """INSERT INTO organization_invitation_events
       (id,invitation_id,organization_id,actor_user_id,event_type,reason_code)
       VALUES ('invite-event-created','invite-client-a','org-a','user-a','CREATED','MANAGER_INVITATION')"""
)
try:
    db.execute(
        """INSERT INTO organization_invitations
           (id,organization_id,email_normalized,intended_role,token_sha256,idempotency_key,invited_by_user_id,expires_at)
           VALUES ('invite-client-a-duplicate','org-a','new-client@example.invalid','CLIENT',?,'invite-idempotency-0002','user-a','2099-01-01T00:00:00Z')""",
        ("b" * 43,),
    )
    raise AssertionError("Only one pending invitation per tenant/email must be allowed.")
except sqlite3.IntegrityError:
    pass
try:
    db.execute(
        """INSERT INTO organization_invitations
           (id,organization_id,email_normalized,intended_role,token_sha256,idempotency_key,invited_by_user_id,expires_at)
           VALUES ('invite-cross-tenant','org-a','cross@example.invalid','CLIENT',?,'invite-idempotency-0003','user-b','2099-01-01T00:00:00Z')""",
        ("c" * 43,),
    )
    raise AssertionError("A manager from another tenant must not create invitations.")
except sqlite3.IntegrityError:
    pass
try:
    db.execute(
        """INSERT INTO organization_invitations
           (id,organization_id,email_normalized,intended_role,token_sha256,idempotency_key,invited_by_user_id,expires_at)
           VALUES ('invite-unassigned','org-a','unassigned-invite@example.invalid','CLIENT',?,'invite-idempotency-0004','user-unassigned','2099-01-01T00:00:00Z')""",
        ("d" * 43,),
    )
    raise AssertionError("A non-member must not create tenant invitations.")
except sqlite3.IntegrityError:
    pass

db.execute(
    """INSERT INTO users (id,role,email,first_name,last_name,password_hash,status,adult_confirmed_at)
       VALUES ('invited-client','client','new-client@example.invalid','New','Client','TEST_ONLY_NOT_AUTHENTICATABLE','active',CURRENT_TIMESTAMP)"""
)
db.execute(
    """INSERT INTO organization_memberships
       (id,organization_id,user_id,role,status,invited_by_user_id,activated_at)
       VALUES ('membership-invited-client','org-a','invited-client','CLIENT','active','user-a',CURRENT_TIMESTAMP)"""
)
db.execute(
    "INSERT INTO clients (id,user_id,tenant_id) VALUES ('client-invited','invited-client','org-a')"
)
db.execute(
    """INSERT INTO organization_resource_links
       (id,organization_id,resource_type,resource_id,status,linked_by_user_id)
       VALUES ('link-invited-client','org-a','client','client-invited','active','user-a')"""
)
db.execute(
    """UPDATE organization_invitations
          SET status='ACCEPTED',accepted_user_id='invited-client',accepted_at=CURRENT_TIMESTAMP
        WHERE id='invite-client-a'"""
)
db.execute(
    """INSERT INTO organization_invitation_events
       (id,invitation_id,organization_id,actor_user_id,event_type,reason_code)
       VALUES ('invite-event-accepted','invite-client-a','org-a','invited-client','ACCEPTED','INVITEE_ACCEPTED')"""
)
assert db.execute(
    "SELECT status,accepted_user_id FROM organization_invitations WHERE id='invite-client-a'"
).fetchone() == ("ACCEPTED","invited-client")
try:
    db.execute("UPDATE organization_invitations SET status='REVOKED',revoked_at=CURRENT_TIMESTAMP WHERE id='invite-client-a'")
    raise AssertionError("Accepted invitations must be terminal.")
except sqlite3.IntegrityError:
    pass
try:
    db.execute("UPDATE organization_invitation_events SET reason_code='ALTERED' WHERE id='invite-event-created'")
    raise AssertionError("Invitation events must be append-only.")
except sqlite3.IntegrityError:
    pass
try:
    db.execute("DELETE FROM organization_invitation_events WHERE id='invite-event-created'")
    raise AssertionError("Invitation events must not be deleted.")
except sqlite3.IntegrityError:
    pass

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
legacy_preview_db.executescript((MIGRATIONS / "0032_repair_organizations_status_index.sql").read_text(encoding="utf-8"))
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

print("PASS: legacy Preview 0023 schema preserved; 0024/0025 tenant scope verified; 0026 preserves existing resource links and 0032 repairs the organization status index.")


# Migration 0035 must be safely re-applicable on a Preview database where 0034
# is already recorded. This mirrors the incremental upgrade path and verifies
# that re-installing the membership guard does not remove the profile guard.
upgrade_0035_db = sqlite3.connect(":memory:")
upgrade_0035_db.execute("PRAGMA foreign_keys = ON")
for migration_name in EXPECTED:
    upgrade_0035_db.executescript((MIGRATIONS / migration_name).read_text(encoding="utf-8"))

def trigger_sql(connection, trigger_name):
    row = connection.execute(
        "SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?", (trigger_name,)
    ).fetchone()
    assert row and row[0], f"Missing required trigger: {trigger_name}"
    return " ".join(row[0].lower().split())

membership_guard_before = trigger_sql(
    upgrade_0035_db, "trg_org_invitation_accept_requires_membership"
)
profile_guard_before = trigger_sql(
    upgrade_0035_db, "trg_org_invitation_accept_requires_confirmed_linked_profile"
)
upgrade_0035_db.executescript(
    (MIGRATIONS / "0035_invitation_acceptance_guard_hardening.sql").read_text(encoding="utf-8")
)
membership_guard_after = trigger_sql(
    upgrade_0035_db, "trg_org_invitation_accept_requires_membership"
)
profile_guard_after = trigger_sql(
    upgrade_0035_db, "trg_org_invitation_accept_requires_confirmed_linked_profile"
)
assert membership_guard_after == membership_guard_before, (
    "0035 must preserve the membership/tenant/inviter/expiry acceptance guard"
)
assert profile_guard_after == profile_guard_before, (
    "0035 must preserve the separate confirmed-profile acceptance guard"
)
# A second application must remain successful and leave both guards unchanged.
upgrade_0035_db.executescript(
    (MIGRATIONS / "0035_invitation_acceptance_guard_hardening.sql").read_text(encoding="utf-8")
)
assert trigger_sql(upgrade_0035_db, "trg_org_invitation_accept_requires_membership") == membership_guard_before
assert trigger_sql(upgrade_0035_db, "trg_org_invitation_accept_requires_confirmed_linked_profile") == profile_guard_before
assert not upgrade_0035_db.execute("PRAGMA foreign_key_check").fetchall()
assert upgrade_0035_db.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
upgrade_0035_db.close()


# Acceptance must also fail when the invitation has expired or its inviter
# loses active OWNER/MANAGER authority after issuing it. These are the exact
# incremental guarantees added by migration 0035; all records are synthetic.
def seed_acceptance_candidate(user_id, email, invitation_id, token_digest, expires_at):
    db.execute(
        """INSERT INTO users
           (id,role,email,first_name,last_name,password_hash,status,adult_confirmed_at)
           VALUES (?, 'client', ?, 'Synthetic', 'Invitee', 'TEST_ONLY_NOT_AUTHENTICATABLE', 'active', CURRENT_TIMESTAMP)""",
        (user_id, email),
    )
    db.execute(
        """INSERT INTO organization_memberships
           (id,organization_id,user_id,role,status,invited_by_user_id,activated_at)
           VALUES (?, 'org-a', ?, 'CLIENT', 'active', 'user-a', CURRENT_TIMESTAMP)""",
        ('membership-' + user_id, user_id),
    )
    db.execute(
        "INSERT INTO clients (id,user_id,tenant_id) VALUES (?,?,'org-a')",
        ('client-' + user_id, user_id),
    )
    db.execute(
        """INSERT INTO organization_resource_links
           (id,organization_id,resource_type,resource_id,status,linked_by_user_id)
           VALUES (?, 'org-a', 'client', ?, 'active', 'user-a')""",
        ('link-' + user_id, 'client-' + user_id),
    )
    db.execute(
        """INSERT INTO organization_invitations
           (id,organization_id,email_normalized,intended_role,token_sha256,idempotency_key,invited_by_user_id,expires_at)
           VALUES (?, 'org-a', ?, 'CLIENT', ?, ?, 'user-a', ?)""",
        (invitation_id, email, token_digest, 'idempotency-' + invitation_id, expires_at),
    )

seed_acceptance_candidate(
    'invited-expired', 'expired@example.invalid', 'invite-expired', 'e' * 43,
    '2000-01-01T00:00:00Z'
)
try:
    db.execute(
        """UPDATE organization_invitations
              SET status='ACCEPTED',accepted_user_id='invited-expired',accepted_at=CURRENT_TIMESTAMP
            WHERE id='invite-expired'"""
    )
    raise AssertionError("An expired invitation must not be accepted.")
except sqlite3.IntegrityError:
    pass
assert db.execute(
    "SELECT status FROM organization_invitations WHERE id='invite-expired'"
).fetchone()[0] == 'PENDING'

seed_acceptance_candidate(
    'invited-revoked-manager', 'revoked-manager@example.invalid',
    'invite-revoked-manager', 'f' * 43, '2099-01-01T00:00:00Z'
)
db.execute(
    "UPDATE organization_memberships SET status='suspended' WHERE organization_id='org-a' AND user_id='user-a'"
)
try:
    db.execute(
        """UPDATE organization_invitations
              SET status='ACCEPTED',accepted_user_id='invited-revoked-manager',accepted_at=CURRENT_TIMESTAMP
            WHERE id='invite-revoked-manager'"""
    )
    raise AssertionError("An invitation must not be accepted after its inviter loses active membership.")
except sqlite3.IntegrityError:
    pass
assert db.execute(
    "SELECT status FROM organization_invitations WHERE id='invite-revoked-manager'"
).fetchone()[0] == 'PENDING'
