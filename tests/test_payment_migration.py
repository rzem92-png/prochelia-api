import pathlib
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
MIGRATION = ROOT / "migrations" / "0005_payment_runtime_schema.sql"
LEGACY_LEDGER_MIGRATION = ROOT / "migrations-preview-canonical" / "0004_atomic_wallet_ledger.sql"

class PaymentMigrationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys=ON")

    def tearDown(self):
        self.db.close()

    def test_migration_runs_and_is_idempotent(self):
        sql = MIGRATION.read_text(encoding="utf-8")
        self.db.executescript(sql)
        self.db.executescript(sql)
        tables = {row[0] for row in self.db.execute(
            "SELECT name FROM sqlite_master WHERE type='table'"
        )}
        expected = {
            "payment_accounts", "wallets", "payment_transactions",
            "payout_requests", "payment_webhook_events", "payment_disputes",
            "payment_reconciliation", "payment_audit", "payment_wallet_ledger",
        }
        self.assertTrue(expected.issubset(tables))

    def test_migration_has_no_destructive_sql(self):
        import re
        sql = MIGRATION.read_text(encoding="utf-8")
        # Ignore comments; reject destructive SQL statements rather than incidental words.
        sql = re.sub(r"--[^\n]*", "", sql).upper()
        for forbidden in (r"\bDROP\s+TABLE\b", r"\bDROP\s+INDEX\b",
                          r"\bDELETE\s+FROM\b"):
            self.assertIsNone(re.search(forbidden, sql, flags=re.MULTILINE))
        # The sole UPDATE is the AFTER INSERT ledger trigger applying a signed balance delta.
        self.assertEqual(len(re.findall(r"\bUPDATE\s+WALLETS\b", sql)), 1)

    def test_unique_idempotency_constraints(self):
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO payment_transactions(id,idempotency_key,type,status) VALUES('t1','same','CHARGE','PENDING')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO payment_transactions(id,idempotency_key,type,status) VALUES('t2','same','CHARGE','PENDING')")
        self.db.execute("INSERT INTO payment_webhook_events(id,provider,event_id,event_type) VALUES('w1','provider','evt1','payment')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO payment_webhook_events(id,provider,event_id,event_type) VALUES('w2','provider','evt1','payment')")

    def test_wallet_ledger_triggers_apply_atomically_and_protect_payout_reservations(self):
        # Simulate an existing database with the original trigger names already installed.
        self.db.executescript(LEGACY_LEDGER_MIGRATION.read_text(encoding="utf-8"))
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        trigger_names = {row[0] for row in self.db.execute(
            "SELECT name FROM sqlite_master WHERE type='trigger'"
        )}
        self.assertIn("trg_payment_wallet_ledger_payout_reserve_guard", trigger_names)
        self.db.execute("INSERT INTO wallets(id,user_id,currency,available_cents) VALUES('wallet-1','user-1','EUR',5000)")
        self.db.execute("""
            INSERT INTO payment_wallet_ledger
              (id,idempotency_key,payout_id,user_id,entry_type,available_delta_cents,reserved_delta_cents,currency)
            VALUES('ledger-1','reserve-1','payout-1','user-1','PAYOUT_RESERVED',-2500,2500,'EUR')
        """)
        self.assertEqual(self.db.execute("SELECT available_cents,reserved_cents FROM wallets WHERE user_id='user-1'").fetchone(), (2500,2500))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("""
                INSERT INTO payment_wallet_ledger
                  (id,idempotency_key,payout_id,user_id,entry_type,available_delta_cents,reserved_delta_cents,currency)
                VALUES('ledger-2','reserve-2','payout-2','user-1','PAYOUT_RESERVED',-3000,3000,'EUR')
            """)
        self.assertEqual(self.db.execute("SELECT available_cents,reserved_cents FROM wallets WHERE user_id='user-1'").fetchone(), (2500,2500))
        # The database invariant applies to every ledger entry type, not only payout reservations.
        with self.assertRaisesRegex(sqlite3.IntegrityError, "PAYMENT_WALLET_NEGATIVE_AVAILABLE_BALANCE"):
            self.db.execute("""
                INSERT INTO payment_wallet_ledger
                  (id,idempotency_key,user_id,entry_type,available_delta_cents,currency)
                VALUES('ledger-3','adjustment-1','user-1','MANUAL_ADJUSTMENT',-2501,'EUR')
            """)
        self.assertEqual(self.db.execute("SELECT available_cents,reserved_cents FROM wallets WHERE user_id='user-1'").fetchone(), (2500,2500))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE payment_wallet_ledger SET available_delta_cents=0 WHERE id='ledger-1'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("DELETE FROM payment_wallet_ledger WHERE id='ledger-1'")

if __name__ == "__main__":
    unittest.main()
