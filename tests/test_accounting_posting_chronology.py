import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "migrations-preview-canonical"


class AccountingPostingChronologyTests(unittest.TestCase):
    def make_database(self):
        db = sqlite3.connect(":memory:")
        db.execute("PRAGMA foreign_keys=ON")
        db.executescript("""
            CREATE TABLE users (id TEXT PRIMARY KEY, status TEXT NOT NULL);
            CREATE TABLE tenants (id TEXT PRIMARY KEY, status TEXT NOT NULL);
            CREATE TABLE tenant_memberships (
                tenant_id TEXT NOT NULL, user_id TEXT NOT NULL,
                role TEXT NOT NULL, status TEXT NOT NULL
            );
            CREATE TABLE supra_audit_events (id TEXT PRIMARY KEY);
            CREATE TABLE supra_approval_requests (id TEXT PRIMARY KEY);
            INSERT INTO users VALUES ('creator', 'active'), ('poster', 'active');
            INSERT INTO tenants VALUES ('tenant-a', 'ACTIVE');
            INSERT INTO tenant_memberships VALUES
              ('tenant-a', 'creator', 'BILLING', 'ACTIVE'),
              ('tenant-a', 'poster', 'OWNER', 'ACTIVE');
        """)
        for number in range(33, 37):
            path = next(MIGRATIONS.glob(f"{number:04d}_*.sql"))
            db.executescript(path.read_text(encoding="utf-8"))
        db.execute(
            """INSERT INTO accounting_entities
               (id,tenant_id,legal_name,country_code,base_currency)
               VALUES ('entity-a','tenant-a','Example Entity','FR','EUR')"""
        )
        db.executemany(
            """INSERT INTO accounting_accounts
               (id,tenant_id,entity_id,account_code,account_name,account_type,normal_balance)
               VALUES (?,?,?,?,?,?,?)""",
            [
                ("cash", "tenant-a", "entity-a", "512", "Cash", "ASSET", "DEBIT"),
                ("capital", "tenant-a", "entity-a", "101", "Capital", "EQUITY", "CREDIT"),
            ],
        )
        return db

    def add_balanced_draft(self, db, journal_id, created_at):
        db.execute(
            """INSERT INTO accounting_journals
               (id,tenant_id,entity_id,journal_code,journal_date,currency,source_type,
                source_id,idempotency_key,created_by,created_at)
               VALUES (?,?,?,'MANUAL','2026-01-01','EUR','MANUAL',?,?,?,?)""",
            (journal_id, "tenant-a", "entity-a", journal_id, journal_id, "creator", created_at),
        )
        db.executemany(
            """INSERT INTO accounting_journal_lines
               (id,tenant_id,entity_id,journal_id,account_id,line_number,side,amount_cents,currency)
               VALUES (?,?,?,?,?,?,?,?,?)""",
            [
                (journal_id + "-d", "tenant-a", "entity-a", journal_id, "cash", 1, "DEBIT", 1000, "EUR"),
                (journal_id + "-c", "tenant-a", "entity-a", journal_id, "capital", 2, "CREDIT", 1000, "EUR"),
            ],
        )

    def test_posting_before_creation_is_rejected_and_equal_timestamp_is_allowed(self):
        db = self.make_database()
        try:
            self.add_balanced_draft(db, "journal-a", "2026-01-01 10:00:00")
            with self.assertRaisesRegex(sqlite3.IntegrityError, "ACCOUNTING_POSTED_AT_PRECEDES_CREATED_AT"):
                db.execute(
                    """UPDATE accounting_journals
                       SET status='POSTED',posted_by='poster',posted_at='2026-01-01 09:59:59'
                       WHERE id='journal-a'"""
                )
            self.assertEqual(
                db.execute("SELECT status FROM accounting_journals WHERE id='journal-a'").fetchone()[0],
                "DRAFT",
            )
            db.execute(
                """UPDATE accounting_journals
                   SET status='POSTED',posted_by='poster',posted_at='2026-01-01 10:00:00'
                   WHERE id='journal-a'"""
            )
            self.assertEqual(
                db.execute("SELECT status FROM accounting_journals WHERE id='journal-a'").fetchone()[0],
                "POSTED",
            )
        finally:
            db.close()


if __name__ == "__main__":
    unittest.main()
