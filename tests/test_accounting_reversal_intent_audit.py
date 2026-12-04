import json
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "audit-accounting-reversal-intents.py"


class AccountingReversalIntentAuditTests(unittest.TestCase):
    def make_database(self, path):
        db = sqlite3.connect(path)
        db.executescript("""
            CREATE TABLE accounting_journals (
                id TEXT PRIMARY KEY,
                tenant_id TEXT NOT NULL,
                entity_id TEXT NOT NULL,
                currency TEXT NOT NULL,
                status TEXT NOT NULL,
                journal_code TEXT NOT NULL,
                source_type TEXT NOT NULL,
                source_id TEXT NOT NULL,
                reversal_of_journal_id TEXT
            );
            INSERT INTO accounting_journals VALUES
                ('original-private-id', 'tenant-private-id', 'entity-private-id',
                 'EUR', 'POSTED', 'MANUAL', 'MANUAL', 'source-private-id', NULL);
        """)
        db.commit()
        db.close()

    def add_reversal(self, path, journal_id, *, tenant="tenant-private-id",
                     entity="entity-private-id", currency="EUR",
                     source_type="REVERSAL", source_id="original-private-id",
                     original="original-private-id", status="DRAFT"):
        db = sqlite3.connect(path)
        db.execute(
            """INSERT INTO accounting_journals
               (id,tenant_id,entity_id,currency,status,journal_code,source_type,source_id,reversal_of_journal_id)
               VALUES(?,?,?,?,?,'REVERSAL',?,?,?)""",
            (journal_id, tenant, entity, currency, status, source_type, source_id, original),
        )
        db.commit()
        db.close()

    def run_audit(self, database):
        return subprocess.run(
            [sys.executable, str(SCRIPT), "--database", str(database)],
            capture_output=True, text=True,
        )

    def test_clean_snapshot_passes_without_emitting_row_values(self):
        with tempfile.TemporaryDirectory() as temp:
            database = Path(temp) / "snapshot.sqlite"
            self.make_database(database)
            self.add_reversal(database, "reversal-private-id")
            result = self.run_audit(database)
            self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
            report = json.loads(result.stdout)
            self.assertTrue(report["read_only"])
            self.assertTrue(report["no_row_values_emitted"])
            self.assertTrue(report["unique_index_ready"])
            self.assertTrue(report["reversal_reference_integrity"])
            for private_value in ("tenant-private-id", "original-private-id", "reversal-private-id"):
                self.assertNotIn(private_value, result.stdout)

    def test_duplicate_draft_and_posted_intents_block_unique_index(self):
        with tempfile.TemporaryDirectory() as temp:
            database = Path(temp) / "snapshot.sqlite"
            self.make_database(database)
            self.add_reversal(database, "reversal-draft")
            self.add_reversal(database, "reversal-posted", status="POSTED")
            result = self.run_audit(database)
            self.assertEqual(result.returncode, 2)
            report = json.loads(result.stdout)
            self.assertEqual(report["duplicate_reversal_groups"], 1)
            self.assertEqual(report["duplicate_reversal_excess_rows"], 1)
            self.assertFalse(report["unique_index_ready"])
            self.assertNotIn("reversal-draft", result.stdout)

    def test_orphan_and_cross_scope_or_malformed_reversal_intents_fail_closed(self):
        with tempfile.TemporaryDirectory() as temp:
            database = Path(temp) / "snapshot.sqlite"
            self.make_database(database)
            self.add_reversal(database, "orphan", original="missing-original",
                              source_id="missing-original")
            self.add_reversal(database, "wrong-scope", tenant="other-tenant")
            self.add_reversal(database, "wrong-source", source_type="MANUAL")
            result = self.run_audit(database)
            self.assertEqual(result.returncode, 2)
            report = json.loads(result.stdout)
            self.assertEqual(report["invalid_reversal_intents"], 3)
            self.assertFalse(report["reversal_reference_integrity"])
            for private_value in ("missing-original", "other-tenant", "wrong-scope"):
                self.assertNotIn(private_value, result.stdout)

    def test_missing_schema_fails_closed(self):
        with tempfile.TemporaryDirectory() as temp:
            database = Path(temp) / "empty.sqlite"
            sqlite3.connect(database).close()
            result = self.run_audit(database)
            self.assertEqual(result.returncode, 2)
            self.assertEqual(json.loads(result.stderr)["error"],
                             "ACCOUNTING_JOURNALS_TABLE_REQUIRED")


if __name__ == "__main__":
    unittest.main()
