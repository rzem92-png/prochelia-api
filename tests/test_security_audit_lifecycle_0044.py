import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATION = ROOT / "migrations-preview-canonical" / "0044_security_records_tenant_scope.sql"


def make_db():
    db = sqlite3.connect(":memory:")
    db.execute("PRAGMA foreign_keys=ON")
    db.executescript("""
      CREATE TABLE tenants(id TEXT PRIMARY KEY, status TEXT NOT NULL);
      CREATE TABLE tenant_memberships(
        user_id TEXT NOT NULL, tenant_id TEXT NOT NULL,
        status TEXT NOT NULL, PRIMARY KEY(user_id, tenant_id)
      );
      CREATE TABLE missions(id TEXT, tenant_id TEXT, client_id TEXT, intervenant_id TEXT);
      CREATE TABLE clients(id TEXT, tenant_id TEXT);
      CREATE TABLE intervenants(id TEXT, tenant_id TEXT);
      CREATE TABLE mission_security(
        id TEXT PRIMARY KEY, mission_id TEXT, client_id TEXT, intervenant_id TEXT, status TEXT
      );
      CREATE TABLE mission_security_attempts(
        id TEXT PRIMARY KEY, security_id TEXT, purpose TEXT, result TEXT,
        actor_user_id TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE security_audit(
        id TEXT PRIMARY KEY, event_type TEXT, mission_id TEXT, user_id TEXT,
        actor_role TEXT, result TEXT, metadata_json TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO tenants(id,status) VALUES ('tenant-a','ACTIVE'),('tenant-b','ACTIVE');
      INSERT INTO tenant_memberships(user_id,tenant_id,status)
        VALUES ('actor-a','tenant-a','ACTIVE'),('actor-b','tenant-b','ACTIVE');
    """)
    db.executescript(MIGRATION.read_text(encoding="utf-8"))
    return db


def audit(db, event_id, tenant, actor, event):
    db.execute(
        """INSERT INTO security_audit(id,event_type,user_id,result,metadata_json,tenant_id)
           VALUES (?,?,?,?,?,?)""",
        (event_id, event, actor, "OK", "{}", tenant),
    )


def test_audit_records_membership_revocation_event():
    db = make_db()
    db.execute("UPDATE tenant_memberships SET status='REVOKED' WHERE user_id='actor-a'")
    audit(db, "revocation-event", "tenant-a", "actor-a", "MEMBERSHIP_REVOKED")
    assert db.execute("SELECT count(*) FROM security_audit WHERE id='revocation-event'").fetchone()[0] == 1


def test_audit_records_suspended_tenant_lifecycle_event():
    db = make_db()
    db.execute("UPDATE tenants SET status='SUSPENDED' WHERE id='tenant-a'")
    audit(db, "tenant-suspend-event", "tenant-a", "actor-a", "TENANT_SUSPENDED")
    assert db.execute("SELECT count(*) FROM security_audit WHERE id='tenant-suspend-event'").fetchone()[0] == 1


def test_audit_allows_system_event_without_actor():
    db = make_db()
    audit(db, "system-event", "tenant-a", None, "SYSTEM_SECURITY_EVENT")
    assert db.execute("SELECT count(*) FROM security_audit WHERE id='system-event'").fetchone()[0] == 1


def test_audit_still_rejects_cross_tenant_actor():
    db = make_db()
    try:
        audit(db, "cross-tenant-event", "tenant-a", "actor-b", "TEST")
    except sqlite3.IntegrityError as exc:
        assert "SECURITY_AUDIT_TENANT_MISMATCH" in str(exc)
    else:
        raise AssertionError("Cross-tenant audit actor was accepted")


def test_audit_remains_append_only():
    db = make_db()
    audit(db, "immutable-event", "tenant-a", "actor-a", "TEST")
    for sql in (
        "UPDATE security_audit SET result='TAMPERED' WHERE id='immutable-event'",
        "DELETE FROM security_audit WHERE id='immutable-event'",
    ):
        try:
            db.execute(sql)
        except sqlite3.IntegrityError as exc:
            assert "SECURITY_AUDIT_APPEND_ONLY" in str(exc)
        else:
            raise AssertionError(f"Audit mutation was accepted: {sql}")


if __name__ == "__main__":
    for case in (
        test_audit_records_membership_revocation_event,
        test_audit_records_suspended_tenant_lifecycle_event,
        test_audit_allows_system_event_without_actor,
        test_audit_still_rejects_cross_tenant_actor,
        test_audit_remains_append_only,
    ):
        case()
    print("PASS: 5 security-audit lifecycle and isolation regression cases")
