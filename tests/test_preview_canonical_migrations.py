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
for name in EXPECTED[:-2]:
    db.executescript((MIGRATIONS / name).read_text(encoding="utf-8"))

# Seed an expired keyed rate-limit subject before the forward-only retention trigger exists.
db.execute(
    "INSERT INTO security_rate_limits (id,bucket,subject_hash,window_start,request_count) VALUES (?,?,?,?,?)",
    ("expired", "GENERAL", "a" * 64, "2000-01-01T00:00:00.000Z", 1),
)
# Apply the final two migrations in order and prove both are safely replayable.
for name in EXPECTED[-2:]:
    db.executescript((MIGRATIONS / name).read_text(encoding="utf-8"))
for name in EXPECTED[-2:]:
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
    ("i-expired", "t2", "expired-legacy@example.test", "7" * 64, "MEMBER", "u2", "2000-01-01"),
)
try:
    db.execute(
        "UPDATE tenant_invitations SET status='ACCEPTED',accepted_by_user_id='u2',accepted_at=CURRENT_TIMESTAMP WHERE id='i-expired'"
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

violations = db.execute("PRAGMA foreign_key_check").fetchall()
assert not violations, f"Tenant fixtures create foreign-key violations: {violations[:10]}"

print(f"PASS: all {len(EXPECTED)} canonical Preview migrations apply from an empty database; tenant invariants, 24h rate-limit retention and foreign_key_check=0.")
