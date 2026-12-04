import sqlite3
from pathlib import Path
import hashlib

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
    "0023_tenant_workspace_foundation.sql",
    "0024_tenant_owner_continuity_guards.sql",
    "0025_tenant_membership_context_invalidation.sql",
    "0026_tenant_membership_context_delete_invalidation.sql",
    "0027_payment_transaction_payout_schema.sql",
    "0028_tenant_membership_user_identity_immutable.sql",
    "0029_tenant_membership_tenant_identity_immutable.sql",
    "0030_tenant_invitation_acceptor_email_guard.sql",
    "0031_security_rate_limit_retention.sql",
    "0032_tenant_invitation_evidence_integrity.sql",
    "0033_tenant_scoped_accounting_ledger.sql",
    "0034_supra_append_only_audit_guards.sql",
    "0035_accounting_entity_base_currency_guard.sql",
    "0036_accounting_journal_actor_membership_guards.sql",
]

actual = sorted(path.name for path in MIGRATIONS.glob("*.sql"))
assert actual == sorted(EXPECTED), (
    f"Canonical Preview migration chain mismatch. Missing={sorted(set(EXPECTED)-set(actual))}; "
    f"unexpected={sorted(set(actual)-set(EXPECTED))}"
)

# Pin exact Git blobs so migration edits cannot silently alter the reviewed chain.
manifest = MIGRATIONS / "SHA1SUMS"
assert manifest.exists(), "Canonical migration blob pin manifest is missing"
pins = {}
for line in manifest.read_text(encoding="utf-8").splitlines():
    line = line.strip()
    if not line or line.startswith("#"):
        continue
    digest, filename = line.split(maxsplit=1)
    pins[filename.strip()] = digest
assert sorted(pins) == sorted(EXPECTED), "Migration blob pin manifest does not exactly match the canonical chain"
for name in EXPECTED:
    raw = (MIGRATIONS / name).read_bytes()
    git_blob = hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest()
    assert git_blob == pins[name], f"Canonical migration blob changed without pin review: {name}"

db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")
# Start from an empty SQLite database, matching a new isolated EU Preview target.
# Apply 0000–0030, then seed an expired rate-limit row before retention 0031.
for name in EXPECTED[:-6]:
    db.executescript((MIGRATIONS / name).read_text(encoding="utf-8"))

# The retention trigger must not exist yet, so the historical expired row survives
# until migration 0031 installs the cleanup-on-next-insert policy.
db.execute(
    "INSERT INTO security_rate_limits (id,bucket,subject_hash,window_start,request_count) VALUES (?,?,?,?,?)",
    ("expired", "GENERAL", "a" * 64, "2000-01-01T00:00:00.000Z", 1),
)
assert db.execute("SELECT COUNT(*) FROM security_rate_limits WHERE id='expired'").fetchone()[0] == 1
assert db.execute(
    "SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name='trg_security_rate_limits_prune_expired'"
).fetchone()[0] == 0

# Apply 0031–0036 in order and prove the entire forward-only tail is safely replayable.
for name in EXPECTED[-6:]:
    db.executescript((MIGRATIONS / name).read_text(encoding="utf-8"))
assert db.execute("SELECT COUNT(*) FROM security_rate_limits WHERE id='expired'").fetchone()[0] == 1
for name in EXPECTED[-6:]:
    db.executescript((MIGRATIONS / name).read_text(encoding="utf-8"))
db.execute(
    """INSERT INTO security_rate_limits (id,bucket,subject_hash,window_start,request_count)
       VALUES ('fresh','GENERAL',?,strftime('%Y-%m-%dT%H:%M:%fZ','now'),1)""",
    ("b" * 64,),
)
assert db.execute("SELECT COUNT(*) FROM security_rate_limits WHERE id='expired'").fetchone()[0] == 0
assert db.execute("SELECT COUNT(*) FROM security_rate_limits WHERE id='fresh'").fetchone()[0] == 1
assert db.execute("SELECT COUNT(*) FROM security_rate_limit_maintenance").fetchone()[0] == 1
trigger = db.execute(
    "SELECT name FROM sqlite_master WHERE type='trigger' AND name='trg_security_rate_limits_prune_expired'"
).fetchone()
assert trigger is not None, "Rate-limit retention trigger missing"

violations = db.execute("PRAGMA foreign_key_check").fetchall()
assert not violations, f"Canonical migration chain creates foreign-key violations: {violations[:10]}"

tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
required = {
    "users", "sessions", "clients", "intervenants", "missions",
    "auth_login_rate_limits", "supra_audit_events",
    "supra_approval_requests", "supra_approval_votes", "supra_approval_events",
    "tenants", "tenant_memberships", "tenant_invitations", "tenant_session_context",
    "payment_accounts", "wallets", "payment_transactions", "payout_requests", "payment_webhook_events",
    "payment_disputes", "payment_reconciliation", "payment_audit",
    "security_rate_limits", "security_rate_limit_maintenance",
    "accounting_entities", "accounting_accounts", "accounting_journals", "accounting_journal_lines",
}
assert required <= tables, f"Canonical migration chain missing tables: {sorted(required-tables)}"

# Payment onboarding readiness requires both account and wallet tables.
db.execute("INSERT INTO payment_accounts(id,user_id,provider) VALUES('pa1','u1','test')")
try:
    db.execute("INSERT INTO payment_accounts(id,user_id,provider) VALUES('pa2','u1','test')")
    raise AssertionError("duplicate payment account user unexpectedly allowed")
except sqlite3.IntegrityError:
    pass


# Payment schema is migration-backed; idempotency and provider event/reconciliation uniqueness are enforced.
db.execute("INSERT INTO payment_transactions(id,idempotency_key,type,status) VALUES('pt1','idem-1','charge','pending')")
try:
    db.execute("INSERT INTO payment_transactions(id,idempotency_key,type,status) VALUES('pt2','idem-1','charge','pending')")
    raise AssertionError("duplicate payment idempotency key unexpectedly allowed")
except sqlite3.IntegrityError:
    pass
db.execute("INSERT INTO payout_requests(id,idempotency_key,wallet_id,user_id,amount_cents) VALUES('po1','payout-idem-1','w1','u1',100)")
try:
    db.execute("INSERT INTO payout_requests(id,idempotency_key,wallet_id,user_id,amount_cents) VALUES('po2','payout-idem-1','w1','u1',100)")
    raise AssertionError("duplicate payout idempotency key unexpectedly allowed")
except sqlite3.IntegrityError:
    pass
db.execute("INSERT INTO payment_webhook_events(id,provider,event_id,event_type) VALUES('wh1','test','evt-1','payment.updated')")
try:
    db.execute("INSERT INTO payment_webhook_events(id,provider,event_id,event_type) VALUES('wh2','test','evt-1','payment.updated')")
    raise AssertionError("duplicate provider webhook event unexpectedly allowed")
except sqlite3.IntegrityError:
    pass
db.execute("INSERT INTO payment_reconciliation(id,provider,external_id) VALUES('rec1','test','ext-1')")
try:
    db.execute("INSERT INTO payment_reconciliation(id,provider,external_id) VALUES('rec2','test','ext-1')")
    raise AssertionError("duplicate provider reconciliation ID unexpectedly allowed")
except sqlite3.IntegrityError:
    pass

# Tenant foundation invariants are tested against SQLite without any remote D1 writes.
db.execute(
    "INSERT INTO users(id,role,email,first_name,last_name,password_hash) VALUES(?,?,?,?,?,?)",
    ("u1", "client", "a@example.test", "A", "Test", "fixture"),
)
db.execute(
    "INSERT INTO users(id,role,email,first_name,last_name,password_hash) VALUES(?,?,?,?,?,?)",
    ("u2", "client", "b@example.test", "B", "Test", "fixture"),
)
db.execute(
    "INSERT INTO users(id,role,email,first_name,last_name,password_hash) VALUES(?,?,?,?,?,?)",
    ("u3", "client", "c@example.test", "C", "Test", "fixture"),
)
db.execute(
    "INSERT INTO users(id,role,email,first_name,last_name,password_hash) VALUES(?,?,?,?,?,?)",
    ("u4", "client", "d@example.test", "D", "Test", "fixture"),
)
db.execute(
    "INSERT INTO users(id,role,email,first_name,last_name,password_hash) VALUES(?,?,?,?,?,?)",
    ("u5", "client", "e@example.test", "E", "Test", "fixture"),
)
db.execute(
    "INSERT INTO tenants(id,kind,display_name,created_by_user_id,country_code) VALUES(?,?,?,?,?)",
    ("t1", "PERSONAL", "A workspace", "u1", "FR"),
)
db.execute(
    "INSERT INTO tenant_memberships(id,tenant_id,user_id,role,status,accepted_at) VALUES(?,?,?,?,?,CURRENT_TIMESTAMP)",
    ("m1", "t1", "u1", "OWNER", "ACTIVE"),
)
db.execute(
    "INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,?)",
    ("s1", "u1", "session-hash-1", "2099-01-01"),
)
db.execute("INSERT INTO tenant_session_context(session_id,tenant_id) VALUES(?,?)", ("s1", "t1"))

# The final ACTIVE OWNER cannot be revoked, suspended, downgraded or deleted.
for sql, params in [
    ("UPDATE tenant_memberships SET role='ADMIN' WHERE id='m1'", ()),
    ("UPDATE tenant_memberships SET status='SUSPENDED' WHERE id='m1'", ()),
    ("UPDATE tenant_memberships SET status='REVOKED',revoked_at=CURRENT_TIMESTAMP WHERE id='m1'", ()),
    ("DELETE FROM tenant_memberships WHERE id='m1'", ()),
]:
    try:
        db.execute(sql, params)
        raise AssertionError("last active owner removal unexpectedly allowed")
    except sqlite3.IntegrityError as error:
        assert "TENANT_LAST_ACTIVE_OWNER_REQUIRED" in str(error)
assert db.execute("SELECT COUNT(*) FROM tenant_memberships WHERE tenant_id='t1' AND role='OWNER' AND status='ACTIVE'").fetchone()[0] == 1

# A second active owner permits controlled transfer/removal of the original owner.
db.execute(
    "INSERT INTO tenant_memberships(id,tenant_id,user_id,role,status,accepted_at) VALUES(?,?,?,?,?,CURRENT_TIMESTAMP)",
    ("m-owner2", "t1", "u2", "OWNER", "ACTIVE"),
)
db.execute(
    "INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,?)",
    ("s2", "u2", "session-hash-2", "2099-01-01"),
)
db.execute("INSERT INTO tenant_session_context(session_id,tenant_id) VALUES(?,?)", ("s2", "t1"))

# Existing membership identity is immutable; transfer must use a new membership
# plus explicit revocation/downgrade, preserving the audit trail.
db.execute("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,?)", ("s-user3", "u3", "session-hash-u3", "2099-01-01"))
try:
    db.execute("UPDATE tenant_memberships SET user_id='u3' WHERE id='m1'")
    raise AssertionError("owner membership identity rewrite unexpectedly allowed")
except sqlite3.IntegrityError as error:
    assert "IMMUTABLE_TENANT_MEMBERSHIP_USER_ID" in str(error)
assert db.execute("SELECT user_id FROM tenant_memberships WHERE id='m1'").fetchone()[0] == "u1"
assert db.execute("SELECT COUNT(*) FROM tenant_session_context WHERE session_id='s1'").fetchone()[0] == 1
assert db.execute("SELECT COUNT(*) FROM tenant_memberships WHERE tenant_id='t1' AND user_id='u3'").fetchone()[0] == 0

# A role downgrade is allowed when another active owner exists, but clears only
# the changed member's context. Restore OWNER and reselect to test revocation.
db.execute("UPDATE tenant_memberships SET role='ADMIN' WHERE id='m1'")
assert db.execute("SELECT COUNT(*) FROM tenant_session_context WHERE session_id='s1'").fetchone()[0] == 0
assert db.execute("SELECT COUNT(*) FROM tenant_session_context WHERE session_id='s2'").fetchone()[0] == 1
assert db.execute("SELECT COUNT(*) FROM tenant_memberships WHERE tenant_id='t1' AND role='OWNER' AND status='ACTIVE'").fetchone()[0] == 1
db.execute("UPDATE tenant_memberships SET role='OWNER' WHERE id='m1'")
db.execute("INSERT INTO tenant_session_context(session_id,tenant_id) VALUES(?,?)", ("s1", "t1"))
db.execute("UPDATE tenant_memberships SET status='REVOKED',revoked_at=CURRENT_TIMESTAMP WHERE id='m1'")
assert db.execute("SELECT COUNT(*) FROM tenant_session_context WHERE session_id='s1'").fetchone()[0] == 0
assert db.execute("SELECT COUNT(*) FROM tenant_memberships WHERE tenant_id='t1' AND role='OWNER' AND status='ACTIVE'").fetchone()[0] == 1

# Deleting a membership clears that user's selected context, while the last active owner remains protected.
db.execute(
    "INSERT INTO tenant_memberships(id,tenant_id,user_id,role,status,accepted_at) VALUES(?,?,?,?,?,CURRENT_TIMESTAMP)",
    ("m-owner3", "t1", "u3", "OWNER", "ACTIVE"),
)
db.execute("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,?)", ("s-owner3", "u3", "hash-owner3", "2099-01-01"))
db.execute("INSERT INTO tenant_session_context(session_id,tenant_id) VALUES(?,?)", ("s-owner3", "t1"))
db.execute("DELETE FROM tenant_memberships WHERE id='m-owner3'")
assert db.execute("SELECT COUNT(*) FROM tenant_session_context WHERE session_id='s-owner3'").fetchone()[0] == 0
assert db.execute("SELECT COUNT(*) FROM tenant_memberships WHERE tenant_id='t1' AND role='OWNER' AND status='ACTIVE'").fetchone()[0] == 1
try:
    db.execute("DELETE FROM tenant_memberships WHERE id='m-owner2'")
    raise AssertionError("last active owner deletion unexpectedly allowed")
except sqlite3.IntegrityError as error:
    assert "TENANT_LAST_ACTIVE_OWNER_REQUIRED" in str(error)

# A session cannot select a tenant without an active membership.
db.execute(
    "INSERT INTO tenants(id,kind,display_name,created_by_user_id) VALUES(?,?,?,?)",
    ("t2", "ORGANIZATION", "Other workspace", "u2"),
)
db.execute(
    "INSERT INTO tenants(id,kind,display_name,created_by_user_id) VALUES(?,?,?,?)",
    ("t3", "ORGANIZATION", "Moved membership destination", "u1"),
)
try:
    db.execute("INSERT INTO tenant_session_context(session_id,tenant_id) VALUES(?,?)", ("s1", "t2"))
    raise AssertionError("cross-tenant session context unexpectedly allowed")
except sqlite3.IntegrityError as error:
    assert "ACTIVE_TENANT_MEMBERSHIP_REQUIRED" in str(error)

# Personal workspaces are unique per creator; active membership needs acceptance evidence.
try:
    db.execute(
        "INSERT INTO tenants(id,kind,display_name,created_by_user_id) VALUES(?,?,?,?)",
        ("t-personal-duplicate", "PERSONAL", "Duplicate", "u1"),
    )
    raise AssertionError("duplicate personal workspace unexpectedly allowed")
except sqlite3.IntegrityError:
    pass
try:
    db.execute(
        "INSERT INTO tenant_memberships(id,tenant_id,user_id,role,status) VALUES(?,?,?,?,?)",
        ("m2", "t2", "u2", "OWNER", "ACTIVE"),
    )
    raise AssertionError("active membership without accepted_at unexpectedly allowed")
except sqlite3.IntegrityError:
    pass

# Invitations store a token hash, forbid OWNER grants, normalize email, and are single-pending per tenant/email.
try:
    db.execute(
        "INSERT INTO tenant_invitations(id,tenant_id,invitee_email,token_hash,role,invited_by_user_id,expires_at) VALUES(?,?,?,?,?,?,?)",
        ("bad-owner-invite", "t2", "b@example.test", "a" * 64, "OWNER", "u2", "2099-01-01"),
    )
    raise AssertionError("OWNER invitation unexpectedly allowed")
except sqlite3.IntegrityError:
    pass
# Direct insertion cannot bypass the pending -> accepted transition guard.
try:
    db.execute(
        """INSERT INTO tenant_invitations
           (id,tenant_id,invitee_email,token_hash,role,status,invited_by_user_id,
            accepted_by_user_id,accepted_at,expires_at)
           VALUES(?,?,?,?,?,'ACCEPTED',?,?,CURRENT_TIMESTAMP,?)""",
        ("i-accepted-insert", "t2", "b@example.test", "e" * 64, "MEMBER",
         "u2", "u2", "2099-01-01"),
    )
    raise AssertionError("direct ACCEPTED invitation insert unexpectedly allowed")
except sqlite3.IntegrityError as error:
    assert "TENANT_INVITATION_INITIAL_STATE_INVALID" in str(error)

try:
    db.execute(
        """INSERT INTO tenant_invitations
           (id,tenant_id,invitee_email,token_hash,role,invited_by_user_id,
            accepted_by_user_id,expires_at)
           VALUES(?,?,?,?,?,?,?,?)""",
        ("i-pending-accepted-user", "t2", "b@example.test", "f" * 64,
         "MEMBER", "u2", "u2", "2099-01-01"),
    )
    raise AssertionError("pending invitation with pre-populated acceptor unexpectedly allowed")
except sqlite3.IntegrityError as error:
    assert "TENANT_INVITATION_INITIAL_STATE_INVALID" in str(error)

db.execute(
    "INSERT INTO tenant_invitations(id,tenant_id,invitee_email,token_hash,role,invited_by_user_id,expires_at) VALUES(?,?,?,?,?,?,?)",
    ("i1", "t2", "b@example.test", "b" * 64, "MEMBER", "u2", "2099-01-01"),
)
try:
    db.execute(
        "INSERT INTO tenant_invitations(id,tenant_id,invitee_email,token_hash,role,invited_by_user_id,expires_at) VALUES(?,?,?,?,?,?,?)",
        ("i2", "t2", "b@example.test", "c" * 64, "VIEWER", "u2", "2099-01-01"),
    )
    raise AssertionError("duplicate pending invitation unexpectedly allowed")
except sqlite3.IntegrityError:
    pass
try:
    db.execute(
        "UPDATE tenant_invitations SET status='ACCEPTED',accepted_by_user_id='u3',accepted_at=CURRENT_TIMESTAMP WHERE id='i1'"
    )
    raise AssertionError("invitation accepted by a different account email")
except sqlite3.IntegrityError as error:
    assert "TENANT_INVITATION_ACCEPTOR_EMAIL_MISMATCH" in str(error)
assert db.execute("SELECT status FROM tenant_invitations WHERE id='i1'").fetchone()[0] == "PENDING"
db.execute(
    "UPDATE tenant_invitations SET status='ACCEPTED',accepted_by_user_id='u2',accepted_at=CURRENT_TIMESTAMP WHERE id='i1'"
)

# Terminal acceptance evidence is immutable after the invitation leaves PENDING.
for sql in [
    "UPDATE tenant_invitations SET accepted_at='2099-01-01' WHERE id='i1'",
    "UPDATE tenant_invitations SET accepted_at='not-a-date' WHERE id='i1'",
    "UPDATE tenant_invitations SET revoked_at=CURRENT_TIMESTAMP WHERE id='i1'",
    "UPDATE tenant_invitations SET expired_at=CURRENT_TIMESTAMP WHERE id='i1'",
]:
    try:
        db.execute(sql)
        raise AssertionError("terminal invitation evidence unexpectedly mutable")
    except sqlite3.IntegrityError as error:
        assert "TENANT_INVITATION_TERMINAL_EVIDENCE_IMMUTABLE" in str(error)

# A PENDING invitation cannot be pre-populated with terminal evidence by UPDATE.
db.execute(
    "INSERT INTO tenant_invitations(id,tenant_id,invitee_email,token_hash,role,invited_by_user_id,expires_at) VALUES(?,?,?,?,?,?,?)",
    ("i-pending-evidence", "t2", "pending-evidence@example.test", "9" * 64, "MEMBER", "u3", "2099-01-01"),
)
try:
    db.execute("UPDATE tenant_invitations SET accepted_at=CURRENT_TIMESTAMP WHERE id='i-pending-evidence'")
    raise AssertionError("pending invitation evidence unexpectedly pre-populated")
except sqlite3.IntegrityError as error:
    assert "TENANT_INVITATION_EVIDENCE_INVALID" in str(error)

# Future or pre-creation acceptance timestamps are rejected at the transition.
for invite_id, token_hash, accepted_at, invitee_email, accepted_user in [
    ("i-future-acceptance", "1" * 64, "2099-01-01", "b@example.test", "u2"),
    ("i-past-acceptance", "2" * 64, "2000-01-01", "d@example.test", "u4"),
]:
    db.execute(
        "INSERT INTO tenant_invitations(id,tenant_id,invitee_email,token_hash,role,invited_by_user_id,expires_at) VALUES(?,?,?,?,?,?,?)",
        (invite_id, "t2", invitee_email, token_hash, "MEMBER", accepted_user, "2099-01-01"),
    )
    try:
        db.execute(
            "UPDATE tenant_invitations SET status='ACCEPTED',accepted_by_user_id=?,accepted_at=? WHERE id=?",
            (accepted_user, accepted_at, invite_id),
        )
        raise AssertionError("invalid acceptance timestamp unexpectedly allowed")
    except sqlite3.IntegrityError as error:
        assert "TENANT_INVITATION_EVIDENCE_INVALID" in str(error)

# Revocation and expiry evidence must be valid at transition and immutable afterward.
db.execute(
    "INSERT INTO tenant_invitations(id,tenant_id,invitee_email,token_hash,role,invited_by_user_id,expires_at) VALUES(?,?,?,?,?,?,?)",
    ("i-revoked", "t2", "revoked@example.test", "3" * 64, "MEMBER", "u3", "2099-01-01"),
)
db.execute("UPDATE tenant_invitations SET status='REVOKED',revoked_at=CURRENT_TIMESTAMP WHERE id='i-revoked'")
try:
    db.execute("UPDATE tenant_invitations SET revoked_at='2099-01-01' WHERE id='i-revoked'")
    raise AssertionError("revocation evidence unexpectedly mutable")
except sqlite3.IntegrityError as error:
    assert "TENANT_INVITATION_TERMINAL_EVIDENCE_IMMUTABLE" in str(error)

db.execute(
    "INSERT INTO tenant_invitations(id,tenant_id,invitee_email,token_hash,role,invited_by_user_id,expires_at) VALUES(?,?,?,?,?,?,?)",
    ("i-expired-valid", "t2", "expired-valid@example.test", "4" * 64, "MEMBER", "u3", "2000-01-01"),
)
db.execute("UPDATE tenant_invitations SET status='EXPIRED',expired_at=CURRENT_TIMESTAMP WHERE id='i-expired-valid'")
try:
    db.execute("UPDATE tenant_invitations SET expired_at='2099-01-01' WHERE id='i-expired-valid'")
    raise AssertionError("expiry evidence unexpectedly mutable")
except sqlite3.IntegrityError as error:
    assert "TENANT_INVITATION_TERMINAL_EVIDENCE_IMMUTABLE" in str(error)

db.execute(
    "INSERT INTO tenant_invitations(id,tenant_id,invitee_email,token_hash,role,invited_by_user_id,expires_at) VALUES(?,?,?,?,?,?,?)",
    ("i-expired-invalid-evidence", "t2", "expired-invalid@example.test", "5" * 64, "MEMBER", "u3", "2000-01-01"),
)
try:
    db.execute("UPDATE tenant_invitations SET status='EXPIRED',expired_at='not-a-date' WHERE id='i-expired-invalid-evidence'")
    raise AssertionError("malformed expiry evidence unexpectedly allowed")
except sqlite3.IntegrityError as error:
    assert "TENANT_INVITATION_EVIDENCE_INVALID" in str(error)

# Tenant creator identity is an immutable authority/audit anchor.
try:
    db.execute("UPDATE tenants SET created_by_user_id='u2' WHERE id='t1'")
    raise AssertionError("tenant creator identity unexpectedly mutable")
except sqlite3.IntegrityError as error:
    assert "TENANT_CREATOR_IMMUTABLE" in str(error)
assert db.execute("SELECT created_by_user_id FROM tenants WHERE id='t1'").fetchone()[0] == "u1"

db.execute(
    "INSERT INTO tenant_invitations(id,tenant_id,invitee_email,token_hash,role,invited_by_user_id,expires_at) VALUES(?,?,?,?,?,?,?)",
    ("i-expired", "t2", "a@example.test", "7" * 64, "MEMBER", "u1", "2000-01-01"),
)
try:
    db.execute(
        "UPDATE tenant_invitations SET status='ACCEPTED',accepted_by_user_id='u1',accepted_at=CURRENT_TIMESTAMP WHERE id='i-expired'"
    )
    raise AssertionError("expired invitation acceptance unexpectedly allowed")
except sqlite3.IntegrityError as error:
    assert "TENANT_INVITATION_EXPIRED" in str(error)
assert db.execute("SELECT status FROM tenant_invitations WHERE id='i-expired'").fetchone()[0] == "PENDING"
db.execute(
    "INSERT INTO tenant_invitations(id,tenant_id,invitee_email,token_hash,role,invited_by_user_id,expires_at) VALUES(?,?,?,?,?,?,?)",
    ("i-invalid-expiry", "t2", "c@example.test", "8" * 64, "MEMBER", "u3", "not-a-date"),
)
try:
    db.execute(
        "UPDATE tenant_invitations SET status='ACCEPTED',accepted_by_user_id='u3',accepted_at=CURRENT_TIMESTAMP WHERE id='i-invalid-expiry'"
    )
    raise AssertionError("invitation with invalid expiry unexpectedly accepted")
except sqlite3.IntegrityError as error:
    assert "TENANT_INVITATION_EXPIRED" in str(error)
assert db.execute("SELECT status FROM tenant_invitations WHERE id='i-invalid-expiry'").fetchone()[0] == "PENDING"


try:
    db.execute("UPDATE tenant_invitations SET status='REVOKED',revoked_at=CURRENT_TIMESTAMP WHERE id='i1'")
    raise AssertionError("accepted invitation status transition unexpectedly allowed")
except sqlite3.IntegrityError:
    pass
try:
    db.execute("UPDATE tenant_invitations SET token_hash=? WHERE id='i1'", ("d" * 64,))
    raise AssertionError("invitation token hash unexpectedly mutable")
except sqlite3.IntegrityError:
    pass

# Membership move and tenant suspension invalidate only the affected selected contexts.
db.execute(
    "INSERT INTO tenant_memberships(id,tenant_id,user_id,role,status,accepted_at) VALUES(?,?,?,?,?,CURRENT_TIMESTAMP)",
    ("m3", "t2", "u1", "OWNER", "ACTIVE"),
)
db.execute(
    "INSERT INTO tenant_memberships(id,tenant_id,user_id,role,status,accepted_at) VALUES(?,?,?,?,?,CURRENT_TIMESTAMP)",
    ("m4", "t2", "u2", "OWNER", "ACTIVE"),
)
# Even with another active owner, identity reassignment is forbidden.
try:
    db.execute("UPDATE tenant_memberships SET user_id='u3' WHERE id='m3'")
    raise AssertionError("owner membership identity rewrite unexpectedly allowed")
except sqlite3.IntegrityError as error:
    assert "IMMUTABLE_TENANT_MEMBERSHIP_USER_ID" in str(error)
assert db.execute("SELECT user_id FROM tenant_memberships WHERE id='m3'").fetchone()[0] == "u1"

# Regular memberships use the same immutable identity rule.
db.execute(
    "INSERT INTO tenant_memberships(id,tenant_id,user_id,role,status,accepted_at) VALUES(?,?,?,?,?,CURRENT_TIMESTAMP)",
    ("m5", "t2", "u3", "MEMBER", "ACTIVE"),
)
try:
    db.execute("UPDATE tenant_memberships SET user_id='u4' WHERE id='m5'")
    raise AssertionError("member identity rewrite unexpectedly allowed")
except sqlite3.IntegrityError as error:
    assert "IMMUTABLE_TENANT_MEMBERSHIP_USER_ID" in str(error)
assert db.execute("SELECT user_id FROM tenant_memberships WHERE id='m5'").fetchone()[0] == "u3"
try:
    db.execute("UPDATE tenant_memberships SET user_id=NULL WHERE id='m5'")
    raise AssertionError("NULL membership identity rewrite unexpectedly allowed")
except sqlite3.IntegrityError as error:
    assert "IMMUTABLE_TENANT_MEMBERSHIP_USER_ID" in str(error)
assert db.execute("SELECT user_id FROM tenant_memberships WHERE id='m5'").fetchone()[0] == "u3"
db.execute(
    "INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,?)",
    ("s3", "u1", "session-hash-3", "2099-01-01"),
)
db.execute(
    "INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,?)",
    ("s4", "u2", "session-hash-4", "2099-01-01"),
)
db.execute("INSERT INTO tenant_session_context(session_id,tenant_id) VALUES(?,?)", ("s3", "t2"))
db.execute("INSERT INTO tenant_session_context(session_id,tenant_id) VALUES(?,?)", ("s4", "t2"))
# Tenant identity is immutable even when another ACTIVE OWNER exists.
try:
    db.execute("UPDATE tenant_memberships SET tenant_id='t3' WHERE id='m3'")
    raise AssertionError("tenant membership moved directly to another tenant")
except sqlite3.IntegrityError as error:
    assert "IMMUTABLE_TENANT_MEMBERSHIP_TENANT_ID" in str(error)
assert db.execute("SELECT tenant_id FROM tenant_memberships WHERE id='m3'").fetchone()[0] == "t2"
assert db.execute("SELECT COUNT(*) FROM tenant_session_context WHERE session_id='s3'").fetchone()[0] == 1
assert db.execute("SELECT COUNT(*) FROM tenant_session_context WHERE session_id='s4'").fetchone()[0] == 1
# A permitted role change still invalidates only the changed user's context.
db.execute("UPDATE tenant_memberships SET role='ADMIN' WHERE id='m3'")
assert db.execute("SELECT COUNT(*) FROM tenant_session_context WHERE session_id='s3'").fetchone()[0] == 0
assert db.execute("SELECT COUNT(*) FROM tenant_session_context WHERE session_id='s4'").fetchone()[0] == 1
db.execute("UPDATE tenants SET status='SUSPENDED' WHERE id='t2'")
assert db.execute("SELECT COUNT(*) FROM tenant_session_context WHERE session_id='s4'").fetchone()[0] == 0

# Tenant-scoped double-entry ledger: schema constraints and posting invariants.
# Billing may create drafts; viewers may read but cannot create or post.
db.execute(
    "INSERT INTO tenant_memberships(id,tenant_id,user_id,role,status,accepted_at) VALUES(?,?,?,?,?,CURRENT_TIMESTAMP)",
    ("m-accounting-billing", "t1", "u4", "BILLING", "ACTIVE"),
)
db.execute(
    "INSERT INTO tenant_memberships(id,tenant_id,user_id,role,status,accepted_at) VALUES(?,?,?,?,?,CURRENT_TIMESTAMP)",
    ("m-accounting-viewer", "t1", "u3", "VIEWER", "ACTIVE"),
)
db.execute("DELETE FROM tenant_memberships WHERE id='m1'")
db.execute(
    "INSERT INTO tenant_memberships(id,tenant_id,user_id,role,status,accepted_at) VALUES(?,?,?,?,?,CURRENT_TIMESTAMP)",
    ("m-accounting-creator", "t1", "u1", "ADMIN", "ACTIVE"),
)
db.execute(
    "INSERT INTO accounting_entities(id,tenant_id,legal_name,country_code,base_currency,status) VALUES(?,?,?,?,?,'ACTIVE')",
    ("entity-a", "t1", "Entity A", "FR", "EUR"),
)

# A draft creator identity cannot be reassigned to a viewer or non-member.
db.execute(
    """INSERT INTO accounting_journals
       (id,tenant_id,entity_id,journal_code,journal_date,currency,source_type,source_id,idempotency_key,created_by)
       VALUES('journal-creator-update','t1','entity-a','MANUAL','2026-01-08','EUR','MANUAL','creator-update','creator-update-idem','u1')"""
)
for actor in ("u3", "u5"):
    try:
        db.execute("UPDATE accounting_journals SET created_by=? WHERE id='journal-creator-update'", (actor,))
        raise AssertionError("journal creator authority rewrite unexpectedly allowed")
    except sqlite3.IntegrityError as error:
        assert "ACCOUNTING_JOURNAL_CREATOR_NOT_ACTIVE_TENANT_MEMBER" in str(error)
assert db.execute("SELECT created_by FROM accounting_journals WHERE id='journal-creator-update'").fetchone()[0] == "u1"
db.execute("DELETE FROM accounting_journals WHERE id='journal-creator-update'")

# A viewer is a real tenant member but cannot create an accounting journal.
try:
    db.execute(
        """INSERT INTO accounting_journals
           (id,tenant_id,entity_id,journal_code,journal_date,currency,source_type,source_id,idempotency_key,created_by)
           VALUES('journal-viewer-create','t1','entity-a','MANUAL','2026-01-08','EUR','MANUAL','viewer-source','viewer-idem','u3')"""
    )
    raise AssertionError("VIEWER unexpectedly created an accounting journal")
except sqlite3.IntegrityError as error:
    assert "ACCOUNTING_JOURNAL_CREATOR_NOT_ACTIVE_TENANT_MEMBER" in str(error)

# A stale ACTIVE membership does not authorize a disabled user to create drafts.
db.execute("UPDATE users SET status='disabled' WHERE id='u4'")
try:
    db.execute(
        """INSERT INTO accounting_journals
           (id,tenant_id,entity_id,journal_code,journal_date,currency,source_type,source_id,idempotency_key,created_by)
           VALUES('journal-disabled-creator','t1','entity-a','MANUAL','2026-01-08','EUR','MANUAL','disabled-source','disabled-idem','u4')"""
    )
    raise AssertionError("disabled user with ACTIVE BILLING membership unexpectedly created a journal")
except sqlite3.IntegrityError as error:
    assert "ACCOUNTING_JOURNAL_CREATOR_NOT_ACTIVE_TENANT_MEMBER" in str(error)
db.execute("UPDATE users SET status='active' WHERE id='u4'")

# Direct SQL cannot insert or mutate a journal into a non-base currency.
try:
    db.execute(
        """INSERT INTO accounting_journals
           (id,tenant_id,entity_id,journal_code,journal_date,currency,source_type,source_id,idempotency_key,created_by)
           VALUES('journal-fx-insert','t1','entity-a','MANUAL','2026-01-09','USD','MANUAL','fx-source','fx-idem-1','u4')"""
    )
    raise AssertionError("foreign-currency journal unexpectedly inserted")
except sqlite3.IntegrityError as error:
    assert "ACCOUNTING_JOURNAL_CURRENCY_MUST_MATCH_ENTITY_BASE" in str(error)

db.execute(
    """INSERT INTO accounting_journals
       (id,tenant_id,entity_id,journal_code,journal_date,currency,source_type,source_id,idempotency_key,created_by)
       VALUES('journal-fx-update','t1','entity-a','MANUAL','2026-01-09','EUR','MANUAL','fx-source','fx-idem-2','u4')"""
)
try:
    db.execute("UPDATE accounting_journals SET currency='USD' WHERE id='journal-fx-update'")
    raise AssertionError("draft journal currency changed away from entity base currency")
except sqlite3.IntegrityError as error:
    assert "ACCOUNTING_JOURNAL_CURRENCY_MUST_MATCH_ENTITY_BASE" in str(error)
assert db.execute("SELECT currency FROM accounting_journals WHERE id='journal-fx-update'").fetchone()[0] == "EUR"
db.execute("DELETE FROM accounting_journals WHERE id='journal-fx-update'")

# This tenant deliberately has no membership; the accounting FK alone must still prevent orphaning.
db.execute(
    "INSERT INTO accounting_entities(id,tenant_id,legal_name,country_code,base_currency,status) VALUES(?,?,?,?,?,'ACTIVE')",
    ("entity-orphan", "t3", "Orphan Guard Entity", "FR", "EUR"),
)
db.execute(
    "INSERT INTO accounting_accounts(id,tenant_id,entity_id,account_code,account_name,account_type,normal_balance) VALUES(?,?,?,?,?,?,?)",
    ("acct-cash", "t1", "entity-a", "512", "Bank", "ASSET", "DEBIT"),
)
db.execute(
    "INSERT INTO accounting_accounts(id,tenant_id,entity_id,account_code,account_name,account_type,normal_balance) VALUES(?,?,?,?,?,?,?)",
    ("acct-capital", "t1", "entity-a", "101", "Capital", "EQUITY", "CREDIT"),
)
try:
    db.execute(
        "INSERT INTO accounting_accounts(id,tenant_id,entity_id,account_code,account_name,account_type,normal_balance) VALUES(?,?,?,?,?,?,?)",
        ("acct-cash-duplicate", "t1", "entity-a", "512", "Duplicate bank", "ASSET", "DEBIT"),
    )
    raise AssertionError("duplicate account code in an entity unexpectedly allowed")
except sqlite3.IntegrityError:
    pass

# The posting boundary also rejects a draft that no longer matches the entity base currency.
db.execute(
    """INSERT INTO accounting_journals
       (id,tenant_id,entity_id,journal_code,journal_date,currency,source_type,source_id,idempotency_key,created_by)
       VALUES('journal-fx-post','t1','entity-a','MANUAL','2026-01-09','EUR','MANUAL','fx-source','fx-idem-3','u4')"""
)
db.execute(
    """INSERT INTO accounting_journal_lines
       (id,tenant_id,entity_id,journal_id,account_id,line_number,side,amount_cents,currency)
       VALUES('fxpl1','t1','entity-a','journal-fx-post','acct-cash',1,'DEBIT',1000,'EUR')"""
)
db.execute(
    """INSERT INTO accounting_journal_lines
       (id,tenant_id,entity_id,journal_id,account_id,line_number,side,amount_cents,currency)
       VALUES('fxpl2','t1','entity-a','journal-fx-post','acct-capital',2,'CREDIT',1000,'EUR')"""
)
db.execute("UPDATE accounting_entities SET base_currency='USD' WHERE id='entity-a'")
try:
    db.execute(
        """UPDATE accounting_journals SET status='POSTED',posted_by='u2',posted_at=CURRENT_TIMESTAMP
           WHERE id='journal-fx-post'"""
    )
    raise AssertionError("foreign-currency draft unexpectedly posted")
except sqlite3.IntegrityError as error:
    assert "ACCOUNTING_JOURNAL_CURRENCY_MUST_MATCH_ENTITY_BASE" in str(error)
assert db.execute("SELECT status FROM accounting_journals WHERE id='journal-fx-post'").fetchone()[0] == "DRAFT"
db.execute("UPDATE accounting_entities SET base_currency='EUR' WHERE id='entity-a'")
db.execute("DELETE FROM accounting_journal_lines WHERE journal_id='journal-fx-post'")
db.execute("DELETE FROM accounting_journals WHERE id='journal-fx-post'")

# Direct insertion as POSTED is prohibited; every journal must begin as DRAFT.
try:
    db.execute(
        """INSERT INTO accounting_journals
           (id,tenant_id,entity_id,journal_code,journal_date,currency,source_type,source_id,
            idempotency_key,status,created_by,posted_by,posted_at)
           VALUES(?,?,?,?,?,?,?,?,?,'POSTED',?,?,CURRENT_TIMESTAMP)""",
        ("journal-direct-post", "t1", "entity-a", "MANUAL", "2026-01-10", "EUR",
         "MANUAL", "source-direct", "idem-direct", "u4", "u2"),
    )
    raise AssertionError("direct POSTED journal insertion unexpectedly allowed")
except sqlite3.IntegrityError as error:
    assert "ACCOUNTING_JOURNAL_MUST_START_AS_DRAFT" in str(error)

db.execute(
    """INSERT INTO accounting_journals
       (id,tenant_id,entity_id,journal_code,journal_date,currency,source_type,source_id,
        idempotency_key,description,status,created_by)
       VALUES(?,?,?,?,?,?,?,?,?,?,'DRAFT',?)""",
    ("journal-posted", "t1", "entity-a", "MANUAL", "2026-01-10", "EUR",
     "MANUAL", "source-posted", "acct-idem-1", "Opening entry", "u4"),
)
db.execute(
    """INSERT INTO accounting_journal_lines
       (id,tenant_id,entity_id,journal_id,account_id,line_number,side,amount_cents,currency)
       VALUES(?,?,?,?,?,?,?,?,?)""",
    ("al1", "t1", "entity-a", "journal-posted", "acct-cash", 1, "DEBIT", 1000, "EUR"),
)
db.execute(
    """INSERT INTO accounting_journal_lines
       (id,tenant_id,entity_id,journal_id,account_id,line_number,side,amount_cents,currency)
       VALUES(?,?,?,?,?,?,?,?,?)""",
    ("al2", "t1", "entity-a", "journal-posted", "acct-capital", 2, "CREDIT", 1000, "EUR"),
)

# An OWNER membership alone is insufficient after the underlying user is disabled.
db.execute("UPDATE users SET status='disabled' WHERE id='u2'")
try:
    db.execute(
        """UPDATE accounting_journals SET status='POSTED',posted_by='u2',posted_at=CURRENT_TIMESTAMP
           WHERE id='journal-posted'"""
    )
    raise AssertionError("disabled OWNER with ACTIVE membership unexpectedly posted a journal")
except sqlite3.IntegrityError as error:
    assert "ACCOUNTING_POSTER_NOT_ACTIVE_TENANT_OWNER_OR_ADMIN" in str(error)
assert db.execute("SELECT status FROM accounting_journals WHERE id='journal-posted'").fetchone()[0] == "DRAFT"
db.execute("UPDATE users SET status='active' WHERE id='u2'")

# An active BILLING member may draft but may not post, even when a different OWNER created the journal.
db.execute(
    """INSERT INTO accounting_journals
       (id,tenant_id,entity_id,journal_code,journal_date,currency,source_type,source_id,idempotency_key,created_by)
       VALUES('journal-billing-poster','t1','entity-a','MANUAL','2026-01-11','EUR','MANUAL','billing-poster','billing-poster-idem','u2')"""
)
db.execute(
    """INSERT INTO accounting_journal_lines
       (id,tenant_id,entity_id,journal_id,account_id,line_number,side,amount_cents,currency)
       VALUES('bpl1','t1','entity-a','journal-billing-poster','acct-cash',1,'DEBIT',100,'EUR')"""
)
db.execute(
    """INSERT INTO accounting_journal_lines
       (id,tenant_id,entity_id,journal_id,account_id,line_number,side,amount_cents,currency)
       VALUES('bpl2','t1','entity-a','journal-billing-poster','acct-capital',2,'CREDIT',100,'EUR')"""
)
try:
    db.execute(
        """UPDATE accounting_journals SET status='POSTED',posted_by='u4',posted_at=CURRENT_TIMESTAMP
           WHERE id='journal-billing-poster'"""
    )
    raise AssertionError("BILLING member unexpectedly posted an accounting journal")
except sqlite3.IntegrityError as error:
    assert "ACCOUNTING_POSTER_NOT_ACTIVE_TENANT_OWNER_OR_ADMIN" in str(error)
assert db.execute("SELECT status FROM accounting_journals WHERE id='journal-billing-poster'").fetchone()[0] == "DRAFT"
db.execute("DELETE FROM accounting_journal_lines WHERE journal_id='journal-billing-poster'")
db.execute("DELETE FROM accounting_journals WHERE id='journal-billing-poster'")

try:
    db.execute("UPDATE accounting_journal_lines SET currency='USD' WHERE id='al1'")
    raise AssertionError("draft line currency mismatch unexpectedly allowed")
except sqlite3.IntegrityError as error:
    assert "ACCOUNTING_JOURNAL_NOT_DRAFT_OR_SCOPE_MISMATCH" in str(error)
try:
    db.execute(
        """INSERT INTO accounting_journal_lines
           (id,tenant_id,entity_id,journal_id,account_id,line_number,side,amount_cents,currency)
           VALUES(?,?,?,?,?,?,?,?,?)""",
        ("al-cross-tenant", "t3", "entity-a", "journal-posted", "acct-cash", 3, "DEBIT", 1, "EUR"),
    )
    raise AssertionError("cross-tenant accounting line unexpectedly allowed")
except sqlite3.IntegrityError:
    pass
try:
    db.execute(
        """UPDATE accounting_journals SET status='POSTED',posted_by='u4',posted_at=CURRENT_TIMESTAMP
           WHERE id='journal-posted'"""
    )
    raise AssertionError("journal creator self-approval unexpectedly allowed")
except sqlite3.IntegrityError as error:
    assert any(marker in str(error) for marker in (
        "ACCOUNTING_POSTING_ACTOR_AND_TIMESTAMP_INVALID",
        "ACCOUNTING_POSTER_NOT_ACTIVE_TENANT_OWNER_OR_ADMIN",
    ))
assert db.execute("SELECT status FROM accounting_journals WHERE id='journal-posted'").fetchone()[0] == "DRAFT"

db.execute(
    """UPDATE accounting_journals SET status='POSTED',posted_by='u2',posted_at=CURRENT_TIMESTAMP
       WHERE id='journal-posted'"""
)
assert db.execute("SELECT status FROM accounting_journals WHERE id='journal-posted'").fetchone()[0] == "POSTED"

for sql, marker in [
    ("UPDATE accounting_journal_lines SET description='tampered' WHERE id='al1'", "POSTED_ACCOUNTING_LINES_IMMUTABLE"),
    ("DELETE FROM accounting_journal_lines WHERE id='al1'", "POSTED_ACCOUNTING_LINES_IMMUTABLE"),
    ("UPDATE accounting_journals SET status='DRAFT' WHERE id='journal-posted'", "POSTED_ACCOUNTING_JOURNAL_IMMUTABLE"),
    ("DELETE FROM accounting_journals WHERE id='journal-posted'", "POSTED_ACCOUNTING_JOURNAL_IMMUTABLE"),
    ("UPDATE accounting_entities SET base_currency='USD' WHERE id='entity-a'", "POSTED_ACCOUNTING_ENTITY_IDENTITY_IMMUTABLE"),
    ("UPDATE accounting_accounts SET account_name='Changed bank' WHERE id='acct-cash'", "POSTED_ACCOUNTING_ACCOUNT_CLASSIFICATION_IMMUTABLE"),
]:
    try:
        db.execute(sql)
        raise AssertionError(f"posted ledger mutation unexpectedly allowed: {sql}")
    except sqlite3.IntegrityError as error:
        assert marker in str(error)

# Unbalanced persisted lines cannot be posted even when the caller supplies valid posting evidence.
db.execute(
    """INSERT INTO accounting_journals
       (id,tenant_id,entity_id,journal_code,journal_date,currency,source_type,source_id,idempotency_key,created_by)
       VALUES('journal-unbalanced','t1','entity-a','MANUAL','2026-01-11','EUR','MANUAL','source-unbalanced','acct-idem-2','u4')"""
)
db.execute(
    """INSERT INTO accounting_journal_lines
       (id,tenant_id,entity_id,journal_id,account_id,line_number,side,amount_cents,currency)
       VALUES('ul1','t1','entity-a','journal-unbalanced','acct-cash',1,'DEBIT',1000,'EUR')"""
)
db.execute(
    """INSERT INTO accounting_journal_lines
       (id,tenant_id,entity_id,journal_id,account_id,line_number,side,amount_cents,currency)
       VALUES('ul2','t1','entity-a','journal-unbalanced','acct-capital',2,'CREDIT',900,'EUR')"""
)
try:
    db.execute(
        """UPDATE accounting_journals SET status='POSTED',posted_by='u2',posted_at=CURRENT_TIMESTAMP
           WHERE id='journal-unbalanced'"""
    )
    raise AssertionError("unbalanced journal unexpectedly posted")
except sqlite3.IntegrityError as error:
    assert "ACCOUNTING_JOURNAL_NOT_BALANCED" in str(error)
assert db.execute("SELECT status FROM accounting_journals WHERE id='journal-unbalanced'").fetchone()[0] == "DRAFT"

# A second independently posted source is reserved for the non-matching reversal test.
db.execute(
    """INSERT INTO accounting_journals
       (id,tenant_id,entity_id,journal_code,journal_date,currency,source_type,source_id,idempotency_key,created_by)
       VALUES('journal-posted-bad-source','t1','entity-a','MANUAL','2026-01-12','EUR','MANUAL','bad-source','acct-idem-bad-source','u4')"""
)
db.execute(
    """INSERT INTO accounting_journal_lines
       (id,tenant_id,entity_id,journal_id,account_id,line_number,side,amount_cents,currency)
       VALUES('bps1','t1','entity-a','journal-posted-bad-source','acct-cash',1,'DEBIT',700,'EUR')"""
)
db.execute(
    """INSERT INTO accounting_journal_lines
       (id,tenant_id,entity_id,journal_id,account_id,line_number,side,amount_cents,currency)
       VALUES('bps2','t1','entity-a','journal-posted-bad-source','acct-capital',2,'CREDIT',700,'EUR')"""
)
db.execute(
    """UPDATE accounting_journals SET status='POSTED',posted_by='u2',posted_at=CURRENT_TIMESTAMP
       WHERE id='journal-posted-bad-source'"""
)

# A reversal must exactly mirror the posted original, including account, side, amount and currency.
db.execute(
    """INSERT INTO accounting_journals
       (id,tenant_id,entity_id,journal_code,journal_date,currency,source_type,source_id,
        idempotency_key,description,created_by,reversal_of_journal_id)
       VALUES('journal-reversal','t1','entity-a','REVERSAL','2026-01-12','EUR','REVERSAL',
              'journal-posted','acct-reversal-1','Exact reversal','u4','journal-posted')"""
)
db.execute(
    """INSERT INTO accounting_journal_lines
       (id,tenant_id,entity_id,journal_id,account_id,line_number,side,amount_cents,currency)
       VALUES('rl1','t1','entity-a','journal-reversal','acct-cash',1,'CREDIT',1000,'EUR')"""
)
db.execute(
    """INSERT INTO accounting_journal_lines
       (id,tenant_id,entity_id,journal_id,account_id,line_number,side,amount_cents,currency)
       VALUES('rl2','t1','entity-a','journal-reversal','acct-capital',2,'DEBIT',1000,'EUR')"""
)
db.execute(
    """UPDATE accounting_journals SET status='POSTED',posted_by='u2',posted_at=CURRENT_TIMESTAMP
       WHERE id='journal-reversal'"""
)

# A second reversal intent is blocked even while the first reversal is already posted.
try:
    db.execute(
        """INSERT INTO accounting_journals
           (id,tenant_id,entity_id,journal_code,journal_date,currency,source_type,source_id,
            idempotency_key,description,created_by,reversal_of_journal_id)
           VALUES('journal-reversal-duplicate','t1','entity-a','REVERSAL','2026-01-13','EUR',
                  'REVERSAL','journal-posted','acct-reversal-duplicate','Duplicate','u4','journal-posted')"""
    )
    raise AssertionError("duplicate reversal intent unexpectedly allowed")
except sqlite3.IntegrityError as error:
    assert "accounting_journals.reversal_of_journal_id" in str(error)
db.execute(
    """INSERT INTO accounting_journals
       (id,tenant_id,entity_id,journal_code,journal_date,currency,source_type,source_id,
        idempotency_key,description,created_by,reversal_of_journal_id)
       VALUES('journal-bad-reversal','t1','entity-a','REVERSAL','2026-01-13','EUR','REVERSAL',
              'journal-posted-bad-source','acct-reversal-2','Bad reversal','u4','journal-posted-bad-source')"""
)
db.execute(
    """INSERT INTO accounting_journal_lines
       (id,tenant_id,entity_id,journal_id,account_id,line_number,side,amount_cents,currency)
       VALUES('brl1','t1','entity-a','journal-bad-reversal','acct-cash',1,'CREDIT',900,'EUR')"""
)
db.execute(
    """INSERT INTO accounting_journal_lines
       (id,tenant_id,entity_id,journal_id,account_id,line_number,side,amount_cents,currency)
       VALUES('brl2','t1','entity-a','journal-bad-reversal','acct-capital',2,'DEBIT',900,'EUR')"""
)
try:
    db.execute(
        """UPDATE accounting_journals SET status='POSTED',posted_by='u2',posted_at=CURRENT_TIMESTAMP
           WHERE id='journal-bad-reversal'"""
    )
    raise AssertionError("non-matching reversal unexpectedly posted")
except sqlite3.IntegrityError as error:
    assert "ACCOUNTING_REVERSAL_MUST_EXACTLY_MIRROR_POSTED_JOURNAL" in str(error)
assert db.execute("SELECT status FROM accounting_journals WHERE id='journal-bad-reversal'").fetchone()[0] == "DRAFT"

# Entity/account active state is checked again at posting, not only at line creation.
db.execute(
    """INSERT INTO accounting_journals
       (id,tenant_id,entity_id,journal_code,journal_date,currency,source_type,source_id,idempotency_key,created_by)
       VALUES('journal-inactive-account','t1','entity-a','MANUAL','2026-01-14','EUR','MANUAL','source-inactive','acct-idem-3','u4')"""
)
db.execute(
    """INSERT INTO accounting_journal_lines
       (id,tenant_id,entity_id,journal_id,account_id,line_number,side,amount_cents,currency)
       VALUES('ial1','t1','entity-a','journal-inactive-account','acct-cash',1,'DEBIT',1000,'EUR')"""
)
db.execute(
    """INSERT INTO accounting_journal_lines
       (id,tenant_id,entity_id,journal_id,account_id,line_number,side,amount_cents,currency)
       VALUES('ial2','t1','entity-a','journal-inactive-account','acct-capital',2,'CREDIT',1000,'EUR')"""
)
db.execute("UPDATE accounting_accounts SET is_active=0 WHERE id='acct-cash'")
try:
    db.execute(
        """UPDATE accounting_journals SET status='POSTED',posted_by='u2',posted_at=CURRENT_TIMESTAMP
           WHERE id='journal-inactive-account'"""
    )
    raise AssertionError("journal using an inactive account unexpectedly posted")
except sqlite3.IntegrityError as error:
    assert "ACCOUNTING_JOURNAL_LINE_SCOPE_OR_ACCOUNT_INVALID" in str(error)
assert db.execute("SELECT status FROM accounting_journals WHERE id='journal-inactive-account'").fetchone()[0] == "DRAFT"
db.execute("UPDATE accounting_accounts SET is_active=1 WHERE id='acct-cash'")

# Suspended tenants cannot acquire new accounting entities, accounts or journals.
try:
    db.execute(
        """INSERT INTO accounting_entities(id,tenant_id,legal_name,country_code,base_currency,status)
           VALUES('entity-suspended','t2','Suspended tenant entity','FR','EUR','ACTIVE')"""
    )
    raise AssertionError("accounting entity for a suspended tenant unexpectedly created")
except sqlite3.IntegrityError as error:
    assert "ACCOUNTING_TENANT_NOT_ACTIVE" in str(error)

# A tenant with an accounting entity cannot be deleted even if it has no membership.
try:
    db.execute("DELETE FROM tenants WHERE id='t3'")
    raise AssertionError("tenant with an accounting entity unexpectedly deleted")
except sqlite3.IntegrityError:
    pass
assert db.execute("SELECT tenant_id FROM accounting_entities WHERE id='entity-orphan'").fetchone()[0] == "t3"

# SUPRA root audit and approval requests are append-only; execution remains schema-disabled.
db.execute(
    """INSERT INTO supra_audit_events
       (id,actor_user_id,actor_role,event_type,domain,action,risk,approval_required)
       VALUES('supra-audit-1','u1','GERANTE','PLAN_CREATED','FINANCE','PLAN_ONLY','LOW',0)"""
)
for sql in [
    "UPDATE supra_audit_events SET action='EXECUTE' WHERE id='supra-audit-1'",
    "DELETE FROM supra_audit_events WHERE id='supra-audit-1'",
]:
    try:
        db.execute(sql)
        raise AssertionError("SUPRA audit event mutation unexpectedly allowed")
    except sqlite3.IntegrityError as error:
        assert "SUPRA_AUDIT_EVENTS_ARE_APPEND_ONLY" in str(error)
db.execute(
    """INSERT INTO supra_approval_requests
       (id,requester_user_id,tenant_id,action,resource_id,payload_hash,payload_json,
        reason,risk,required_approvals,expires_at)
       VALUES('supra-approval-1','u1','t1','PLAN_ONLY','resource-1',?, '{}',
              'sandbox test','LOW',1,'2099-01-01')""",
    ("a" * 64,),
)
# A tenant suspension is rechecked at the journal creation boundary.
db.execute("UPDATE tenants SET status='SUSPENDED' WHERE id='t1'")
try:
    db.execute(
        """INSERT INTO accounting_journals
           (id,tenant_id,entity_id,journal_code,journal_date,currency,source_type,source_id,idempotency_key,created_by)
           VALUES('journal-suspended-tenant','t1','entity-a','MANUAL','2026-01-15','EUR','MANUAL','source-suspended','acct-idem-suspended','u4')"""
    )
    raise AssertionError("journal creation for a suspended tenant unexpectedly allowed")
except sqlite3.IntegrityError as error:
    assert "ACCOUNTING_ENTITY_OR_TENANT_NOT_ACTIVE" in str(error)

try:
    db.execute("DELETE FROM supra_approval_requests WHERE id='supra-approval-1'")
    raise AssertionError("SUPRA approval request deletion unexpectedly allowed")
except sqlite3.IntegrityError as error:
    assert "APPROVAL_REQUESTS_ARE_APPEND_ONLY" in str(error)

violations = db.execute("PRAGMA foreign_key_check").fetchall()
assert not violations, f"Tenant fixtures create foreign-key violations: {violations[:10]}"

print(f"PASS: all {len(EXPECTED)} canonical Preview migrations apply from an empty database; tenant, accounting-ledger, SUPRA append-only, 24h rate-limit and foreign_key_check invariants hold.")
