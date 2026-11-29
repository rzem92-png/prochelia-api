import pathlib
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
MIGRATION = ROOT / "migrations" / "0005_payment_runtime_schema.sql"
LEDGER_MIGRATION = ROOT / "migrations" / "0004_atomic_wallet_ledger.sql"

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
        sql = re.sub(r"--[^\\n]*", "", sql).upper()
        for forbidden in (r"\\bDROP\\s+TABLE\\b", r"\\bDROP\\s+INDEX\\b",
                          r"\\bDELETE\\s+FROM\\b", r"^\\s*UPDATE\\s+"):
            self.assertIsNone(re.search(forbidden, sql, flags=re.MULTILINE))

    def test_unique_idempotency_constraints(self):
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO payment_transactions(id,idempotency_key,type,status) VALUES('t1','same','CHARGE','PENDING')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO payment_transactions(id,idempotency_key,type,status) VALUES('t2','same','CHARGE','PENDING')")
        self.db.execute("INSERT INTO payment_webhook_events(id,provider,event_id,event_type) VALUES('w1','provider','evt1','payment')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO payment_webhook_events(id,provider,event_id,event_type) VALUES('w2','provider','evt1','payment')")

    def test_wallet_ledger_applies_reservation_atomically(self):
        self.db.executescript(LEDGER_MIGRATION.read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO wallets(id,user_id,currency,available_cents) VALUES('w1','u1','EUR',1000)")
        self.db.execute("""INSERT INTO payment_wallet_ledger
            (id,idempotency_key,user_id,entry_type,available_delta_cents,reserved_delta_cents,currency)
            VALUES('l1','reserve-1','u1','PAYOUT_RESERVE',-400,400,'EUR')""")
        row=self.db.execute("SELECT available_cents,reserved_cents,pending_cents,paid_cents FROM wallets WHERE id='w1'").fetchone()
        self.assertEqual(row,(600,400,0,0))

    def test_wallet_ledger_rejects_negative_protected_balances(self):
        self.db.executescript(LEDGER_MIGRATION.read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO wallets(id,user_id,currency,available_cents,reserved_cents) VALUES('w1','u1','EUR',100,0)")
        for entry_type, pending, reserved, paid in [
            ("PENDING_RELEASE",-1,0,0),("PAYOUT_RELEASE",0,-1,0),("PAID_REVERSAL",0,0,-1)
        ]:
            with self.assertRaises(sqlite3.IntegrityError):
                self.db.execute("""INSERT INTO payment_wallet_ledger
                    (id,idempotency_key,user_id,entry_type,pending_delta_cents,reserved_delta_cents,paid_delta_cents,currency)
                    VALUES(?,?,?,?,?,?,?,'EUR')""",(f"l-{entry_type}",f"key-{entry_type}",'u1',entry_type,pending,reserved,paid))

    def test_wallet_ledger_rejects_integer_overflow(self):
        self.db.executescript(LEDGER_MIGRATION.read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO wallets(id,user_id,currency,available_cents) VALUES('w1','u1','EUR',9223372036854775807)")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("""INSERT INTO payment_wallet_ledger
                (id,idempotency_key,user_id,entry_type,available_delta_cents,currency)
                VALUES('l1','overflow-1','u1','CREDIT',1,'EUR')""")

    def test_wallet_ledger_is_append_only(self):
        self.db.executescript(LEDGER_MIGRATION.read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO wallets(id,user_id,currency,available_cents) VALUES('w1','u1','EUR',100)")
        self.db.execute("""INSERT INTO payment_wallet_ledger
            (id,idempotency_key,user_id,entry_type,available_delta_cents,currency)
            VALUES('l1','append-1','u1','CREDIT',10,'EUR')""")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE payment_wallet_ledger SET available_delta_cents=20 WHERE id='l1'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("DELETE FROM payment_wallet_ledger WHERE id='l1'")

    def test_wallet_ledger_rejects_negative_available_without_receivable_ledger(self):
        self.db.executescript(LEDGER_MIGRATION.read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO wallets(id,user_id,currency,available_cents) VALUES('w1','u1','EUR',100)")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("""INSERT INTO payment_wallet_ledger
                (id,idempotency_key,user_id,entry_type,available_delta_cents,currency)
                VALUES('l1','negative-available-1','u1','REFUND_REVERSAL',-101,'EUR')""")
        # Reversal remains disabled until a separate receivable/debt ledger exists.
        self.assertEqual(self.db.execute("SELECT available_cents FROM wallets WHERE id='w1'").fetchone()[0],100)

if __name__ == "__main__":
    unittest.main()
