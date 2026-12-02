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
    "0023_security_rate_limit_retention.sql",
]

actual = sorted(path.name for path in MIGRATIONS.glob("*.sql"))
assert actual == sorted(EXPECTED), (
    f"Canonical Preview migration chain mismatch. Missing={sorted(set(EXPECTED)-set(actual))}; "
    f"unexpected={sorted(set(actual)-set(EXPECTED))}"
)

db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")
# Start from a truly empty D1 database, matching the newly created EU Preview target.
for name in EXPECTED[:-1]:
    db.executescript((MIGRATIONS / name).read_text(encoding="utf-8"))

# Seed an expired pseudonymous rate-limit row before the forward-only cleanup trigger exists.
db.execute(
    "INSERT INTO security_rate_limits (id,bucket,subject_hash,window_start,request_count) VALUES (?,?,?,?,?)",
    ("expired", "GENERAL", "a" * 64, "2000-01-01T00:00:00.000Z", 1),
)
db.executescript((MIGRATIONS / EXPECTED[-1]).read_text(encoding="utf-8"))
# Replaying the additive migration must be harmless.
db.executescript((MIGRATIONS / EXPECTED[-1]).read_text(encoding="utf-8"))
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
}
assert required <= tables, f"Canonical migration chain missing tables: {sorted(required-tables)}"

print(f"PASS: all {len(EXPECTED)} canonical Preview migrations apply from an empty D1 database; rate-limit subject hashes expire after 24h; foreign_key_check=0.")
