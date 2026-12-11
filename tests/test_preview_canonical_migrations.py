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
    "0024_nexus_cyber_shield.sql",
    "0025_master_complement_initial_seed.sql",
    "0026_payment_runtime_schema.sql",
    "0027_payment_ledger_trigger_hardening.sql",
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

# The canonical bootstrap must seed the current BELYBUZ identity, not the legacy name.
brand = db.execute(
    "SELECT brand_key, name FROM brand_identity WHERE id='seed-brand-belybuz'"
).fetchone()
assert brand == ("BELYBUZ", "BELYBUZ"), f"unexpected canonical brand seed: {brand}"
assert db.execute(
    "SELECT COUNT(*) FROM brand_identity WHERE brand_key='PROCHELIA'"
).fetchone()[0] == 0, "legacy brand identity must not be seeded into the BELYBUZ Preview"

integrity = db.execute("PRAGMA integrity_check").fetchone()[0]
assert integrity == "ok", f"Canonical migration SQLite integrity_check failed: {integrity}"

violations = db.execute("PRAGMA foreign_key_check").fetchall()
assert not violations, f"Canonical migration chain creates foreign-key violations: {violations[:10]}"

tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
required = {
    "users", "sessions", "clients", "intervenants", "missions",
    "auth_login_rate_limits", "supra_audit_events",
    "supra_approval_requests", "supra_approval_votes", "supra_approval_events",
    "organizations", "organization_memberships", "organization_resource_links",
    "cyber_ip_blocks", "cyber_security_events",
}
assert required <= tables, f"Canonical migration chain missing tables: {sorted(required-tables)}"

db.execute("INSERT INTO users (id,role,email,first_name,last_name,password_hash) VALUES ('tenant-owner','GERANTE','owner@example.test','Owner','One','hash')")
db.execute("INSERT INTO organizations (id,display_name,created_by_user_id) VALUES ('org-a','Organization A','tenant-owner')")
db.execute("INSERT INTO organization_memberships (id,organization_id,user_id,role,status) VALUES ('m-a','org-a','tenant-owner','OWNER','active')")
for sql, message in [
    ("INSERT INTO organization_memberships (id,organization_id,user_id,role,status) VALUES ('m-a2','org-a','tenant-owner','ADMIN','active')", "duplicate membership unexpectedly accepted"),
    ("INSERT INTO organization_memberships (id,organization_id,user_id,role,status) VALUES ('m-bad','org-a','tenant-owner','PLATFORM_ADMIN','active')", "unsupported role unexpectedly accepted"),
]:
    try:
        db.execute(sql)
        raise AssertionError(message)
    except sqlite3.IntegrityError:
        pass
db.execute("INSERT INTO organization_resource_links (id,organization_id,resource_type,resource_id,linked_by_user_id) VALUES ('link-a','org-a','client','client-1','tenant-owner')")
try:
    db.execute("INSERT INTO organization_resource_links (id,organization_id,resource_type,resource_id,linked_by_user_id) VALUES ('link-a2','org-a','client','client-1','tenant-owner')")
    raise AssertionError("duplicate resource link unexpectedly accepted")
except sqlite3.IntegrityError:
    pass


# Payment wallet ledger invariants: atomic balance updates, idempotency and immutability.
db.execute("INSERT INTO wallets (id,user_id,currency,available_cents,pending_cents,reserved_cents,paid_cents) VALUES ('wallet-a','tenant-owner','EUR',1000,0,0,0)")
db.execute("""
    INSERT INTO payment_wallet_ledger
      (id,idempotency_key,user_id,entry_type,available_delta_cents,currency)
    VALUES ('ledger-a','ledger-key-a','tenant-owner','CREDIT',250,'EUR')
""")
balance = db.execute("SELECT available_cents FROM wallets WHERE id='wallet-a'").fetchone()[0]
assert balance == 1250, f"ledger insert did not atomically update wallet balance: {balance}"

try:
    db.execute("""
        INSERT INTO payment_wallet_ledger
          (id,idempotency_key,user_id,entry_type,available_delta_cents,currency)
        VALUES ('ledger-duplicate','ledger-key-a','tenant-owner','CREDIT',250,'EUR')
    """)
    raise AssertionError("duplicate payment ledger idempotency key unexpectedly accepted")
except sqlite3.IntegrityError:
    pass

for sql, message in [
    ("UPDATE payment_wallet_ledger SET available_delta_cents=999 WHERE id='ledger-a'", "immutable payment ledger update unexpectedly accepted"),
    ("DELETE FROM payment_wallet_ledger WHERE id='ledger-a'", "immutable payment ledger delete unexpectedly accepted"),
    ("""INSERT INTO payment_wallet_ledger
       (id,idempotency_key,user_id,entry_type,pending_delta_cents,currency)
       VALUES ('ledger-overdraw','ledger-key-overdraw','tenant-owner','DEBIT',-1,'EUR')""",
     "negative protected pending balance unexpectedly accepted"),
]:
    try:
        db.execute(sql)
        raise AssertionError(message)
    except sqlite3.IntegrityError:
        pass

assert db.execute("SELECT available_cents FROM wallets WHERE id='wallet-a'").fetchone()[0] == 1250

# The forward migration preserves receivables and rejects overflow/currency mismatch.
db.execute("""INSERT INTO payment_wallet_ledger
  (id,idempotency_key,user_id,entry_type,available_delta_cents,currency)
  VALUES ('ledger-receivable','ledger-key-receivable','tenant-owner','REFUND_REVERSAL',-1300,'EUR')""")
assert db.execute("SELECT available_cents FROM wallets WHERE id='wallet-a'").fetchone()[0] == -50
db.execute("UPDATE wallets SET available_cents=9223372036854775807 WHERE id='wallet-a'")
try:
    db.execute("""INSERT INTO payment_wallet_ledger
      (id,idempotency_key,user_id,entry_type,available_delta_cents,currency)
      VALUES ('ledger-overflow','ledger-key-overflow','tenant-owner','CREDIT',1,'EUR')""")
    raise AssertionError('wallet integer overflow unexpectedly accepted')
except sqlite3.IntegrityError:
    pass
db.execute("UPDATE wallets SET available_cents=-50 WHERE id='wallet-a'")
try:
    db.execute("""INSERT INTO payment_wallet_ledger
      (id,idempotency_key,user_id,entry_type,available_delta_cents,currency)
      VALUES ('ledger-currency','ledger-key-currency','tenant-owner','CREDIT',1,'USD')""")
    raise AssertionError('wallet currency mismatch unexpectedly accepted')
except sqlite3.IntegrityError:
    pass
assert db.execute("SELECT available_cents FROM wallets WHERE id='wallet-a'").fetchone()[0] == -50
# Cyber Shield security events are a genuinely append-only audit trail.
db.execute("""INSERT INTO cyber_security_events (id,event_type,reason_code)
              VALUES ('cyber-event-a','IP_BLOCK_CREATED','BRUTE_FORCE')""")
for sql, message in [
    ("UPDATE cyber_security_events SET reason_code='OTHER' WHERE id='cyber-event-a'",
     "Cyber Shield security event update unexpectedly accepted"),
    ("DELETE FROM cyber_security_events WHERE id='cyber-event-a'",
     "Cyber Shield security event delete unexpectedly accepted"),
    ("""INSERT OR REPLACE INTO cyber_security_events
       (id,event_type,reason_code) VALUES ('cyber-event-a','IP_BLOCK_REPLACED','OTHER')""",
     "Cyber Shield security event REPLACE unexpectedly accepted"),
]:
    try:
        db.execute(sql)
        raise AssertionError(message)
    except sqlite3.IntegrityError as exc:
        assert "CYBER_SECURITY_EVENTS_APPEND_ONLY" in str(exc), str(exc)
assert db.execute("SELECT reason_code FROM cyber_security_events WHERE id='cyber-event-a'").fetchone()[0] == "BRUTE_FORCE"



print(f"PASS: all {len(EXPECTED)} canonical Preview migrations apply; tenant, immutable Cyber Shield audit, and payment-ledger constraints hold; foreign_key_check=0.")
