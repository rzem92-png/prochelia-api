import hashlib
import json
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "audit-accounting-actor-authority.py"


class AccountingActorAuthorityAuditTests(unittest.TestCase):
    def make_database(self, path):
        db = sqlite3.connect(path)
        db.executescript("""
            CREATE TABLE users (id TEXT PRIMARY KEY, status TEXT NOT NULL);
            CREATE TABLE tenant_memberships (
                tenant_id TEXT NOT NULL, user_id TEXT NOT NULL,
                role TEXT NOT NULL, status TEXT NOT NULL
            );
            CREATE TABLE accounting_journals (
                id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL,
                created_by TEXT NOT NULL, status TEXT NOT NULL,
                posted_by TEXT, posted_at TEXT,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            INSERT INTO users VALUES
                ('owner-private', 'active'),
                ('billing-private', 'active'),
                ('inactive-private', 'inactive'),
                ('admin-private', 'active');
            INSERT INTO tenant_memberships VALUES
                ('tenant-private', 'owner-private', 'OWNER', 'ACTIVE'),
                ('tenant-private', 'billing-private', 'BILLING', 'ACTIVE'),
                ('tenant-private', 'inactive-private', 'OWNER', 'ACTIVE'),
                ('tenant-private', 'admin-private', 'ADMIN', 'ACTIVE');
            INSERT INTO accounting_journals(id,tenant_id,created_by,status,posted_by,posted_at) VALUES
                ('draft-private', 'tenant-private', 'billing-private', 'DRAFT', NULL, NULL),
                ('posted-private', 'tenant-private', 'billing-private', 'POSTED',
                 'owner-private', CURRENT_TIMESTAMP);
        """)
        db.commit()
        db.close()

    def run_audit(self, database):
        return subprocess.run(
            [sys.executable, str(SCRIPT), "--database", str(database)],
            capture_output=True, text=True,
        )

    def test_clean_snapshot_passes_and_emits_no_row_values_or_mutations(self):
        with tempfile.TemporaryDirectory() as temp:
            database = Path(temp) / "snapshot.sqlite"
            self.make_database(database)
            before = hashlib.sha256(database.read_bytes()).hexdigest()
            result = self.run_audit(database)
            after = hashlib.sha256(database.read_bytes()).hexdigest()
            self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
            self.assertEqual(before, after)
            report = json.loads(result.stdout)
            self.assertTrue(report["read_only"])
            self.assertTrue(report["no_row_values_emitted"])
            self.assertTrue(report["preflight_passed"])
            for private_value in (
                "tenant-private", "owner-private", "billing-private",
                "draft-private", "posted-private"
            ):
                self.assertNotIn(private_value, result.stdout)

    def test_inactive_or_unmembered_creators_fail_closed(self):
        with tempfile.TemporaryDirectory() as temp:
            database = Path(temp) / "snapshot.sqlite"
            self.make_database(database)
            db = sqlite3.connect(database)
            db.executemany(
                "INSERT INTO accounting_journals(id,tenant_id,created_by,status,posted_by,posted_at) VALUES(?,?,?,?,?,?)",
                [
                    ("missing-member", "tenant-private", "unknown-user", "DRAFT", None, None),
                    ("inactive-creator", "tenant-private", "inactive-private", "DRAFT", None, None),
                ],
            )
            db.commit()
            db.close()
            result = self.run_audit(database)
            self.assertEqual(result.returncode, 2)
            report = json.loads(result.stdout)
            self.assertEqual(report["invalid_creator_rows"], 2)
            self.assertFalse(report["creator_authority_integrity"])
            self.assertNotIn("unknown-user", result.stdout)

    def test_posting_requires_distinct_active_owner_or_admin_and_valid_time(self):
        with tempfile.TemporaryDirectory() as temp:
            database = Path(temp) / "snapshot.sqlite"
            self.make_database(database)
            db = sqlite3.connect(database)
            db.executemany(
                "INSERT INTO accounting_journals(id,tenant_id,created_by,status,posted_by,posted_at) VALUES(?,?,?,?,?,?)",
                [
                    ("billing-poster", "tenant-private", "billing-private", "POSTED",
                     "billing-private", "2026-01-01 00:00:00"),
                    ("self-approved", "tenant-private", "owner-private", "POSTED",
                     "owner-private", "2026-01-01 00:00:00"),
                    ("future-posting", "tenant-private", "billing-private", "POSTED",
                     "owner-private", "2999-01-01 00:00:00"),
                    ("posted-before-created", "tenant-private", "billing-private", "POSTED",
                     "owner-private", "2000-01-01 00:00:00"),
                ],
            )
            db.execute(
                "UPDATE accounting_journals SET created_at='2025-01-01 00:00:00' WHERE id IN ('billing-poster','self-approved','future-posting','posted-before-created')"
            )
            db.execute(
                "UPDATE accounting_journals SET created_at='2001-01-01 00:00:00' WHERE id='posted-before-created'"
            )
            db.commit()
            db.close()
            result = self.run_audit(database)
            self.assertEqual(result.returncode, 2)
            report = json.loads(result.stdout)
            self.assertEqual(report["invalid_poster_rows"], 3)
            self.assertEqual(report["invalid_posting_chronology_rows"], 1)
            self.assertFalse(report["poster_authority_and_separation_of_duties"])
            self.assertFalse(report["posting_chronology_integrity"])

    def test_posted_journal_with_malformed_creation_time_fails_closed(self):
        with tempfile.TemporaryDirectory() as temp:
            database = Path(temp) / "snapshot.sqlite"
            self.make_database(database)
            db = sqlite3.connect(database)
            db.execute(
                "UPDATE accounting_journals SET created_at='not-a-time' WHERE id='posted-private'"
            )
            db.commit()
            db.close()
            result = self.run_audit(database)
            self.assertEqual(result.returncode, 2)
            report = json.loads(result.stdout)
            self.assertEqual(report["invalid_posting_chronology_rows"], 1)
            self.assertFalse(report["posting_chronology_integrity"])
            self.assertNotIn("posted-private", result.stdout)

    def test_draft_posting_evidence_and_unknown_status_fail_closed(self):
        with tempfile.TemporaryDirectory() as temp:
            database = Path(temp) / "snapshot.sqlite"
            self.make_database(database)
            db = sqlite3.connect(database)
            db.executemany(
                "INSERT INTO accounting_journals(id,tenant_id,created_by,status,posted_by,posted_at) VALUES(?,?,?,?,?,?)",
                [
                    ("draft-with-poster", "tenant-private", "billing-private", "DRAFT",
                     "owner-private", "2026-01-01 00:00:00"),
                    ("unknown-status", "tenant-private", "billing-private", "VOID", None, None),
                ],
            )
            db.commit()
            db.close()
            result = self.run_audit(database)
            self.assertEqual(result.returncode, 2)
            report = json.loads(result.stdout)
            self.assertEqual(report["drafts_with_posting_evidence"], 1)
            self.assertEqual(report["unknown_status_rows"], 1)

    def test_missing_schema_fails_closed(self):
        with tempfile.TemporaryDirectory() as temp:
            database = Path(temp) / "empty.sqlite"
            sqlite3.connect(database).close()
            result = self.run_audit(database)
            self.assertEqual(result.returncode, 2)
            error_line = result.stderr.strip().splitlines()[-1]
            self.assertEqual(
                json.loads(error_line)["error"],
                "ACCOUNTING_ACTOR_AUDIT_SCHEMA_INCOMPLETE",
            )


if __name__ == "__main__":
    unittest.main()
