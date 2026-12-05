import pathlib
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
MIGRATION = ROOT / "migrations" / "0005_payment_runtime_schema.sql"
LEGACY_LEDGER_MIGRATION = ROOT / "migrations-preview-canonical" / "0004_atomic_wallet_ledger.sql"

LOYALTY_IDEMPOTENCY_MIGRATION = ROOT / "migrations" / "0007_loyalty_idempotency.sql"
LOYALTY_BALANCE_SCOPE_MIGRATION = ROOT / "migrations" / "0008_loyalty_balance_scope_unique.sql"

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


    def test_payment_account_remains_pending_until_verified_provider_flow(self):
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.db.executescript((ROOT / "migrations" / "0016_payment_account_unverified_state_lock.sql").read_text(encoding="utf-8"))
        self.db.execute(
            "INSERT INTO payment_accounts(id,user_id,provider) VALUES('account-pending','user-pending','psp_adapter')"
        )
        invalid = [
            ("provider-id", "provider_account_id", "external-account-1"),
            ("enabled-payouts", "payouts_enabled", 1),
            ("enabled-charges", "charges_enabled", 1),
            ("active-status", "status", "active"),
            ("onboarded-status", "onboarding_status", "complete"),
            ("wrong-currency", "currency", "USD"),
        ]
        for suffix, column, value in invalid:
            with self.subTest(suffix=suffix):
                with self.assertRaisesRegex(sqlite3.IntegrityError, "PAYMENT_ACCOUNT_REQUIRES_VERIFIED_PROVIDER_FLOW"):
                    self.db.execute(
                        f"INSERT INTO payment_accounts(id,user_id,provider,{column}) VALUES(?,?,?,?)",
                        (f"account-{suffix}", f"user-{suffix}", "psp_adapter", value)
                    )
        for statement in (
            "UPDATE payment_accounts SET payouts_enabled=1 WHERE id='account-pending'",
            "UPDATE payment_accounts SET provider_account_id='external-account-1' WHERE id='account-pending'",
            "UPDATE payment_accounts SET status='active' WHERE id='account-pending'",
            "DELETE FROM payment_accounts WHERE id='account-pending'",
        ):
            with self.subTest(statement=statement):
                with self.assertRaisesRegex(sqlite3.IntegrityError, "PAYMENT_ACCOUNT_IMMUTABLE_UNTIL_VERIFIED_WEBHOOK"):
                    self.db.execute(statement)
        self.assertEqual(
            self.db.execute("SELECT provider_account_id,status,onboarding_status,payouts_enabled,charges_enabled,currency FROM payment_accounts WHERE id='account-pending'").fetchone(),
            (None,"pending","required",0,0,"EUR")
        )

    def test_verified_nonfinancial_webhook_processing_and_audit_are_atomic(self):
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.db.execute(
            "INSERT INTO payment_webhook_events(id,provider,event_id,event_type,signature_valid,payload_hash) VALUES(?,?,?,?,1,?)",
            ("webhook-1", "psp_adapter", "evt-good", "account.updated", "a" * 43)
        )
        self.assertEqual(
            self.db.execute("SELECT processed,processed_at IS NOT NULL FROM payment_webhook_events WHERE id='webhook-1'").fetchone(),
            (1, 1)
        )
        self.assertEqual(
            self.db.execute("SELECT COUNT(*) FROM payment_audit WHERE id='psp-webhook:psp_adapter:evt-good' AND event_type='PSP_WEBHOOK_PROCESSED' AND result='OK'").fetchone()[0],
            1
        )
        # An audit-key collision must abort the event insert and its processed marker.
        self.db.execute("INSERT INTO payment_audit(id,event_type,result) VALUES('psp-webhook:psp_adapter:evt-collision','SEED','OK')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO payment_webhook_events(id,provider,event_id,event_type,signature_valid,payload_hash) VALUES(?,?,?,?,1,?)",
                ("webhook-collision", "psp_adapter", "evt-collision", "customer.updated", "b" * 43)
            )
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM payment_webhook_events WHERE id='webhook-collision'").fetchone()[0], 0)
        # Financial event types and unverified rows cannot use this notification-only path.
        for event_type, valid, event_id in (("payment_succeeded", 1, "evt-financial"), ("account.updated", 0, "evt-unverified")):
            with self.assertRaises(sqlite3.IntegrityError):
                self.db.execute(
                    "INSERT INTO payment_webhook_events(id,provider,event_id,event_type,signature_valid,payload_hash) VALUES(?,?,?,?,?,?)",
                    (f"webhook-{event_id}", "psp_adapter", event_id, event_type, valid, "c" * 43)
                )
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM payment_webhook_events WHERE event_id IN ('evt-financial','evt-unverified')").fetchone()[0], 0)

    def test_wallet_balances_can_only_be_created_and_changed_through_ledger(self):
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.db.executescript((ROOT / "migrations" / "0014_wallet_ledger_balance_enforcement.sql").read_text(encoding="utf-8"))
        with self.assertRaisesRegex(sqlite3.IntegrityError, "PAYMENT_WALLET_INITIAL_BALANCE_MUST_BE_ZERO"):
            self.db.execute("INSERT INTO wallets(id,user_id,currency,available_cents) VALUES('wallet-forged','user-forged','EUR',1000)")
        self.db.execute("INSERT INTO wallets(id,user_id,currency) VALUES('wallet-ledger-only','user-ledger-only','EUR')")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "PAYMENT_WALLET_BALANCE_LEDGER_MISMATCH"):
            self.db.execute("UPDATE wallets SET available_cents=1000 WHERE id='wallet-ledger-only'")
        self.db.execute(
            "INSERT INTO payment_wallet_ledger(id,idempotency_key,user_id,entry_type,available_delta_cents,currency) VALUES(?,?,?,?,?,?)",
            ("wallet-credit", "wallet-credit", "user-ledger-only", "TEST_CREDIT", 1000, "EUR")
        )
        self.db.executescript((ROOT / "migrations" / "0015_payment_wallet_ledger_scope_guard.sql").read_text(encoding="utf-8"))
        self.assertEqual(self.db.execute("SELECT available_cents,pending_cents,reserved_cents,paid_cents FROM wallets WHERE id='wallet-ledger-only'").fetchone(), (1000,0,0,0))
        for statement in (
            "UPDATE wallets SET available_cents=1500 WHERE id='wallet-ledger-only'",
            "UPDATE wallets SET user_id='attacker' WHERE id='wallet-ledger-only'",
            "UPDATE wallets SET currency='USD' WHERE id='wallet-ledger-only'",
            "DELETE FROM wallets WHERE id='wallet-ledger-only'",
        ):
            with self.subTest(statement=statement):
                with self.assertRaises(sqlite3.IntegrityError):
                    self.db.execute(statement)
        self.assertEqual(self.db.execute("SELECT user_id,currency,available_cents FROM wallets WHERE id='wallet-ledger-only'").fetchone(), ("user-ledger-only","EUR",1000))

    def test_payout_request_trigger_is_all_or_nothing(self):
        sql = (ROOT / "migrations" / "0005_payment_runtime_schema.sql").read_text(encoding="utf-8")
        self.db.executescript(sql)
        self.db.executescript((ROOT / "migrations" / "0014_wallet_ledger_balance_enforcement.sql").read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO wallets(id,user_id,currency) VALUES('wallet-p','user-p','EUR')")
        self.db.execute("INSERT INTO payment_wallet_ledger(id,idempotency_key,user_id,entry_type,available_delta_cents,currency) VALUES('wallet-credit-p','wallet-credit-p','user-p','TEST_CREDIT',5000,'EUR')")
        self.db.executescript((ROOT / "migrations" / "0015_payment_wallet_ledger_scope_guard.sql").read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO payout_requests(id,idempotency_key,wallet_id,user_id,amount_cents,currency,mode,provider,status) VALUES('payout-ok','idem-ok','wallet-p','user-p',2500,'EUR','standard','psp_adapter','requested')")
        self.assertEqual(self.db.execute("SELECT available_cents,reserved_cents FROM wallets WHERE id='wallet-p'").fetchone(), (2500,2500))
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM payment_wallet_ledger WHERE payout_id='payout-ok' AND idempotency_key='payout-reserve:idem-ok'").fetchone()[0], 1)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM payment_audit WHERE id='payout-request:idem-ok' AND payout_id='payout-ok'").fetchone()[0], 1)
        self.db.execute("INSERT INTO payment_audit(id,event_type,result) VALUES('payout-request:idem-fail','SEED','OK')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO payout_requests(id,idempotency_key,wallet_id,user_id,amount_cents,currency,mode,provider,status) VALUES('payout-fail','idem-fail','wallet-p','user-p',1000,'EUR','standard','psp_adapter','requested')")
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM payout_requests WHERE id='payout-fail'").fetchone()[0], 0)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM payment_wallet_ledger WHERE payout_id='payout-fail'").fetchone()[0], 0)
        self.assertEqual(self.db.execute("SELECT available_cents,reserved_cents FROM wallets WHERE id='wallet-p'").fetchone(), (2500,2500))

    def test_payout_sql_guard_rejects_nonpositive_noninteger_and_unsupported_requests(self):
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.db.executescript((ROOT / "migrations" / "0014_wallet_ledger_balance_enforcement.sql").read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO wallets(id,user_id,currency) VALUES('wallet-guard','user-guard','EUR')")
        self.db.execute("INSERT INTO payment_wallet_ledger(id,idempotency_key,user_id,entry_type,available_delta_cents,currency) VALUES('wallet-credit-guard','wallet-credit-guard','user-guard','TEST_CREDIT',5000,'EUR')")
        self.db.executescript((ROOT / "migrations" / "0015_payment_wallet_ledger_scope_guard.sql").read_text(encoding="utf-8"))
        invalid = [
            ("zero", 0, "EUR", "standard", "idem-zero", "PAYOUT_AMOUNT_MUST_BE_POSITIVE_INTEGER"),
            ("negative", -100, "EUR", "standard", "idem-negative", "PAYOUT_AMOUNT_MUST_BE_POSITIVE_INTEGER"),
            ("fractional", 12.5, "EUR", "standard", "idem-fractional", "PAYOUT_AMOUNT_MUST_BE_POSITIVE_INTEGER"),
            ("bad-mode", 100, "EUR", "instant", "idem-bad-mode", "PAYOUT_MODE_INVALID"),
            ("bad-currency", 100, "USD", "standard", "idem-bad-currency", "PAYOUT_CURRENCY_UNSUPPORTED"),
            ("blank-idem", 100, "EUR", "standard", "   ", "PAYOUT_IDENTITY_INVALID"),
            ("long-idem", 100, "EUR", "standard", "x" * 201, "PAYOUT_IDENTITY_INVALID"),
        ]
        for suffix, amount, currency, mode, idem, expected in invalid:
            with self.subTest(suffix=suffix):
                with self.assertRaisesRegex(sqlite3.IntegrityError, expected):
                    self.db.execute(
                        "INSERT INTO payout_requests(id,idempotency_key,wallet_id,user_id,amount_cents,currency,mode,provider,status) VALUES(?,?,?,?,?,?,?,?,?)",
                        (f"payout-{suffix}", idem, "wallet-guard", "user-guard", amount, currency, mode, "psp_adapter", "requested")
                    )
                self.assertEqual(self.db.execute("SELECT COUNT(*) FROM payout_requests WHERE id=?", (f"payout-{suffix}",)).fetchone()[0], 0)
        self.assertEqual(self.db.execute("SELECT available_cents,reserved_cents FROM wallets WHERE id='wallet-guard'").fetchone(), (5000, 0))
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM payment_wallet_ledger WHERE user_id='user-guard'").fetchone()[0], 1)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM payment_audit WHERE user_id='user-guard'").fetchone()[0], 0)

    def test_webhook_evidence_is_immutable_after_one_way_atomic_processing(self):
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.db.executescript((ROOT / "migrations" / "0013_payment_webhook_event_immutable_evidence.sql").read_text(encoding="utf-8"))
        self.db.execute(
            "INSERT INTO payment_webhook_events(id,provider,event_id,event_type,signature_valid,payload_hash) VALUES(?,?,?,?,1,?)",
            ("webhook-immutable", "psp_adapter", "evt-immutable", "account.updated", "a" * 43)
        )
        self.assertEqual(
            self.db.execute("SELECT processed,processed_at IS NOT NULL FROM payment_webhook_events WHERE id='webhook-immutable'").fetchone(),
            (1, 1)
        )
        self.assertEqual(
            self.db.execute("SELECT COUNT(*) FROM payment_audit WHERE id='psp-webhook:psp_adapter:evt-immutable' AND result='OK'").fetchone()[0],
            1
        )
        for statement in (
            "UPDATE payment_webhook_events SET event_type='payment_succeeded' WHERE id='webhook-immutable'",
            "UPDATE payment_webhook_events SET payload_hash='" + "b" * 43 + "' WHERE id='webhook-immutable'",
            "UPDATE payment_webhook_events SET signature_valid=0 WHERE id='webhook-immutable'",
            "UPDATE payment_webhook_events SET processed=0,processed_at=NULL WHERE id='webhook-immutable'",
            "DELETE FROM payment_webhook_events WHERE id='webhook-immutable'",
        ):
            with self.subTest(statement=statement):
                with self.assertRaisesRegex(sqlite3.IntegrityError, "PAYMENT_WEBHOOK_EVENT_IMMUTABLE"):
                    self.db.execute(statement)
        self.assertEqual(
            self.db.execute("SELECT event_type,signature_valid,payload_hash,processed FROM payment_webhook_events WHERE id='webhook-immutable'").fetchone(),
            ("account.updated", 1, "a" * 43, 1)
        )

    def test_payment_audit_is_append_only(self):
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.db.executescript((ROOT / "migrations" / "0012_payment_audit_append_only.sql").read_text(encoding="utf-8"))
        self.db.execute(
            "INSERT INTO payment_audit(id,event_type,transaction_id,user_id,result,metadata_json) VALUES(?,?,?,?,?,?)",
            ("audit-immutable", "PAYMENT_TEST_EVENT", "tx-1", "user-1", "OK", '{"source":"test"}')
        )
        with self.assertRaisesRegex(sqlite3.IntegrityError, "PAYMENT_AUDIT_APPEND_ONLY"):
            self.db.execute("UPDATE payment_audit SET result='REWRITTEN',metadata_json='{}' WHERE id='audit-immutable'")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "PAYMENT_AUDIT_APPEND_ONLY"):
            self.db.execute("DELETE FROM payment_audit WHERE id='audit-immutable'")
        self.assertEqual(
            self.db.execute("SELECT event_type,transaction_id,user_id,result,metadata_json FROM payment_audit WHERE id='audit-immutable'").fetchone(),
            ("PAYMENT_TEST_EVENT", "tx-1", "user-1", "OK", '{"source":"test"}')
        )

    def test_payout_request_cannot_be_updated_or_deleted_after_atomic_reservation(self):
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.db.executescript((ROOT / "migrations" / "0014_wallet_ledger_balance_enforcement.sql").read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO wallets(id,user_id,currency) VALUES('wallet-immutable','user-immutable','EUR')")
        self.db.execute("INSERT INTO payment_wallet_ledger(id,idempotency_key,user_id,entry_type,available_delta_cents,currency) VALUES('wallet-credit-immutable','wallet-credit-immutable','user-immutable','TEST_CREDIT',5000,'EUR')")
        self.db.executescript((ROOT / "migrations" / "0015_payment_wallet_ledger_scope_guard.sql").read_text(encoding="utf-8"))
        self.db.execute(
            "INSERT INTO payout_requests(id,idempotency_key,wallet_id,user_id,amount_cents,currency,mode,provider,status) VALUES(?,?,?,?,?,?,?,?,?)",
            ("payout-immutable", "idem-immutable", "wallet-immutable", "user-immutable", 1200, "EUR", "standard", "psp_adapter", "requested")
        )
        self.db.executescript((ROOT / "migrations" / "0009_payout_request_immutable_lifecycle.sql").read_text(encoding="utf-8"))
        mutations = [
            "UPDATE payout_requests SET amount_cents=1 WHERE id='payout-immutable'",
            "UPDATE payout_requests SET user_id='attacker' WHERE id='payout-immutable'",
            "UPDATE payout_requests SET wallet_id='other-wallet' WHERE id='payout-immutable'",
            "UPDATE payout_requests SET status='paid' WHERE id='payout-immutable'",
            "UPDATE payout_requests SET provider_payout_id='external-1' WHERE id='payout-immutable'",
            "DELETE FROM payout_requests WHERE id='payout-immutable'",
        ]
        for statement in mutations:
            with self.subTest(statement=statement):
                with self.assertRaisesRegex(sqlite3.IntegrityError, "PAYOUT_REQUEST_IMMUTABLE"):
                    self.db.execute(statement)
        self.assertEqual(
            self.db.execute("SELECT id,user_id,amount_cents,currency,mode,status,provider_payout_id FROM payout_requests WHERE id='payout-immutable'").fetchone(),
            ("payout-immutable", "user-immutable", 1200, "EUR", "standard", "requested", None)
        )
        self.assertEqual(
            self.db.execute("SELECT available_cents,reserved_cents FROM wallets WHERE id='wallet-immutable'").fetchone(),
            (3800, 1200)
        )
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM payment_wallet_ledger WHERE payout_id='payout-immutable'").fetchone()[0], 1)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM payment_audit WHERE payout_id='payout-immutable' AND event_type='PAYOUT_REQUESTED'").fetchone()[0], 1)

    def test_dispute_insert_hold_and_audit_are_all_or_nothing(self):
        base = (ROOT / "migrations" / "0005_payment_runtime_schema.sql").read_text(encoding="utf-8")
        self.db.executescript(base)
        self.db.execute("INSERT INTO payment_transactions(id,idempotency_key,mission_id,client_id,intervenant_id,type,status,gross_cents) VALUES('tx-ok','tx-idem','mission-ok','client-1','worker-1','CHARGE','paid',5000)")
        migration = (ROOT / "migrations" / "0006_payment_dispute_atomicity.sql").read_text(encoding="utf-8")
        self.db.executescript(migration)
        self.db.execute("INSERT INTO payment_disputes(id,mission_id,transaction_id,client_id,intervenant_id,opened_by_user_id,status,reason,amount_cents) VALUES('dispute-ok','mission-ok','tx-ok','client-1','worker-1','client-user','open','quality',1000)")
        self.assertEqual(self.db.execute("SELECT status FROM payment_transactions WHERE id='tx-ok'").fetchone()[0], "held")
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM payment_audit WHERE id='payment-dispute:dispute-ok' AND user_id='client-user'").fetchone()[0], 1)
        self.db.execute("INSERT INTO payment_transactions(id,idempotency_key,mission_id,client_id,intervenant_id,type,status,gross_cents) VALUES('tx-fail','tx-idem-fail','mission-fail','client-2','worker-2','CHARGE','paid',5000)")
        self.db.execute("INSERT INTO payment_audit(id,event_type,result) VALUES('payment-dispute:dispute-fail','SEED','OK')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO payment_disputes(id,mission_id,transaction_id,client_id,intervenant_id,opened_by_user_id,status,reason,amount_cents) VALUES('dispute-fail','mission-fail','tx-fail','client-2','worker-2','manager-user','open','quality',1000)")
        self.assertEqual(self.db.execute("SELECT status FROM payment_transactions WHERE id='tx-fail'").fetchone()[0], "paid")
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM payment_disputes WHERE id='dispute-fail'").fetchone()[0], 0)

    def test_dispute_cannot_be_updated_or_deleted_without_atomic_resolution(self):
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO payment_transactions(id,idempotency_key,mission_id,client_id,intervenant_id,type,status,gross_cents) VALUES('tx-immutable','tx-immutable-idem','mission-immutable','client-immutable','worker-immutable','CHARGE','paid',5000)")
        self.db.executescript((ROOT / "migrations" / "0006_payment_dispute_atomicity.sql").read_text(encoding="utf-8"))
        self.db.execute(
            "INSERT INTO payment_disputes(id,mission_id,transaction_id,client_id,intervenant_id,opened_by_user_id,status,reason,amount_cents) VALUES(?,?,?,?,?,?,'open',?,?)",
            ("dispute-immutable", "mission-immutable", "tx-immutable", "client-immutable", "worker-immutable", "client-user", "quality", 1000)
        )
        self.db.executescript((ROOT / "migrations" / "0010_payment_dispute_immutable_until_atomic_resolution.sql").read_text(encoding="utf-8"))
        for statement in (
            "UPDATE payment_disputes SET status='resolved',resolution='refund' WHERE id='dispute-immutable'",
            "UPDATE payment_disputes SET opened_by_user_id='attacker' WHERE id='dispute-immutable'",
            "UPDATE payment_disputes SET amount_cents=1 WHERE id='dispute-immutable'",
            "DELETE FROM payment_disputes WHERE id='dispute-immutable'",
        ):
            with self.subTest(statement=statement):
                with self.assertRaisesRegex(sqlite3.IntegrityError, "PAYMENT_DISPUTE_IMMUTABLE"):
                    self.db.execute(statement)
        self.assertEqual(
            self.db.execute("SELECT status,reason,amount_cents,opened_by_user_id FROM payment_disputes WHERE id='dispute-immutable'").fetchone(),
            ("open", "quality", 1000, "client-user")
        )
        self.assertEqual(self.db.execute("SELECT status FROM payment_transactions WHERE id='tx-immutable'").fetchone()[0], "held")
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM payment_audit WHERE id='payment-dispute:dispute-immutable' AND user_id='client-user' AND result='OK'").fetchone()[0], 1)

    def test_payment_transaction_allows_only_atomic_dispute_hold_transition(self):
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO payment_transactions(id,idempotency_key,mission_id,client_id,intervenant_id,type,status,gross_cents) VALUES('tx-guarded','tx-guarded-idem','mission-guarded','client-guarded','worker-guarded','CHARGE','paid',5000)")
        self.db.execute("INSERT INTO payment_transactions(id,idempotency_key,mission_id,client_id,intervenant_id,type,status,gross_cents) VALUES('tx-no-dispute','tx-no-dispute-idem','mission-no-dispute','client-no-dispute','worker-no-dispute','CHARGE','paid',4000)")
        self.db.executescript((ROOT / "migrations" / "0006_payment_dispute_atomicity.sql").read_text(encoding="utf-8"))
        self.db.executescript((ROOT / "migrations" / "0011_payment_transaction_immutable_guard.sql").read_text(encoding="utf-8"))
        self.db.execute(
            "INSERT INTO payment_disputes(id,mission_id,transaction_id,client_id,intervenant_id,opened_by_user_id,status,reason,amount_cents) VALUES(?,?,?,?,?,?,'open',?,?)",
            ("dispute-guarded", "mission-guarded", "tx-guarded", "client-guarded", "worker-guarded", "client-user", "quality", 1000)
        )
        self.assertEqual(self.db.execute("SELECT status FROM payment_transactions WHERE id='tx-guarded'").fetchone()[0], "held")
        for statement in (
            "UPDATE payment_transactions SET status='paid' WHERE id='tx-guarded'",
            "UPDATE payment_transactions SET gross_cents=1 WHERE id='tx-guarded'",
            "UPDATE payment_transactions SET provider_payment_id='psp-paid' WHERE id='tx-guarded'",
            "DELETE FROM payment_transactions WHERE id='tx-guarded'",
            "UPDATE payment_transactions SET status='held' WHERE id='tx-no-dispute'",
        ):
            with self.subTest(statement=statement):
                with self.assertRaisesRegex(sqlite3.IntegrityError, "PAYMENT_TRANSACTION_IMMUTABLE"):
                    self.db.execute(statement)
        self.assertEqual(
            self.db.execute("SELECT status,gross_cents,provider_payment_id FROM payment_transactions WHERE id='tx-guarded'").fetchone(),
            ("held", 5000, None)
        )
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM payment_audit WHERE id='payment-dispute:dispute-guarded' AND result='OK'").fetchone()[0], 1)

    def test_dispute_requires_nonblank_actor_and_rolls_back_everything(self):
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.db.executescript((ROOT / "migrations" / "0006_payment_dispute_atomicity.sql").read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO payment_transactions(id,idempotency_key,mission_id,client_id,intervenant_id,type,status,gross_cents) VALUES('tx-no-actor','tx-no-actor-idem','mission-no-actor','client-1','worker-1','CHARGE','paid',5000)")
        for actor in (None, ""):
            with self.assertRaisesRegex(sqlite3.IntegrityError, "PAYMENT_DISPUTE_ACTOR_REQUIRED"):
                self.db.execute("INSERT INTO payment_disputes(id,mission_id,transaction_id,client_id,intervenant_id,opened_by_user_id,status,reason,amount_cents) VALUES(?,?,?,?,?,?, 'open','quality',1000)", (f"dispute-no-actor-{actor!s}", "mission-no-actor", "tx-no-actor", "client-1", "worker-1", actor))
            self.assertEqual(self.db.execute("SELECT status FROM payment_transactions WHERE id='tx-no-actor'").fetchone()[0], "paid")
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM payment_disputes WHERE transaction_id='tx-no-actor'").fetchone()[0], 0)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM payment_audit WHERE transaction_id='tx-no-actor'").fetchone()[0], 0)

    def test_dispute_trigger_rejects_direct_sql_scope_actor_and_duplicate_bypasses(self):
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO payment_transactions(id,idempotency_key,mission_id,client_id,intervenant_id,type,status,gross_cents) VALUES('tx-guard','tx-guard-idem','mission-guard','client-guard','worker-guard','CHARGE','paid',5000)")
        migration = (ROOT / "migrations" / "0006_payment_dispute_atomicity.sql").read_text(encoding="utf-8")
        self.db.executescript(migration)

        valid = ("dispute-guard","mission-guard","tx-guard","client-guard","worker-guard","client-user","open","quality",1000)
        self.db.execute("INSERT INTO payment_disputes(id,mission_id,transaction_id,client_id,intervenant_id,opened_by_user_id,status,reason,amount_cents) VALUES(?,?,?,?,?,?,?,?,?)", valid)
        self.assertEqual(self.db.execute("SELECT status FROM payment_transactions WHERE id='tx-guard'").fetchone()[0], "held")

        with self.assertRaisesRegex(sqlite3.IntegrityError, "PAYMENT_DISPUTE_ALREADY_OPEN"):
            self.db.execute("INSERT INTO payment_disputes(id,mission_id,transaction_id,client_id,intervenant_id,opened_by_user_id,status,reason,amount_cents) VALUES(?,?,?,?,?,?,?,?,?)",
                            ("dispute-duplicate","mission-guard","tx-guard","client-guard","worker-guard","client-user","open","duplicate",1000))
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM payment_disputes WHERE transaction_id='tx-guard'").fetchone()[0], 1)

        self.db.execute("INSERT INTO payment_transactions(id,idempotency_key,mission_id,client_id,intervenant_id,type,status,gross_cents) VALUES('tx-scope','tx-scope-idem','mission-scope','client-real','worker-real','CHARGE','paid',5000)")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "PAYMENT_DISPUTE_TRANSACTION_SCOPE_INVALID"):
            self.db.execute("INSERT INTO payment_disputes(id,mission_id,transaction_id,client_id,intervenant_id,opened_by_user_id,status,reason,amount_cents) VALUES(?,?,?,?,?,?,?,?,?)",
                            ("dispute-scope","mission-scope","tx-scope","client-attacker","worker-real","client-user","open","scope",1000))
        with self.assertRaisesRegex(sqlite3.IntegrityError, "PAYMENT_DISPUTE_ACTOR_REQUIRED"):
            self.db.execute("INSERT INTO payment_disputes(id,mission_id,transaction_id,client_id,intervenant_id,opened_by_user_id,status,reason,amount_cents) VALUES(?,?,?,?,?,?,?,?,?)",
                            ("dispute-no-actor","mission-scope","tx-scope","client-real","worker-real",None,"open","no actor",1000))
        self.assertEqual(self.db.execute("SELECT status FROM payment_transactions WHERE id='tx-scope'").fetchone()[0], "paid")
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM payment_disputes WHERE transaction_id='tx-scope'").fetchone()[0], 0)

    def test_unique_idempotency_constraints(self):
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO payment_transactions(id,idempotency_key,type,status) VALUES('t1','same','CHARGE','PENDING')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO payment_transactions(id,idempotency_key,type,status) VALUES('t2','same','CHARGE','PENDING')")
        self.db.execute("INSERT INTO payment_webhook_events(id,provider,event_id,event_type,signature_valid,payload_hash) VALUES('w1','provider','evt1','account.updated',1,?)", ("a" * 43,))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO payment_webhook_events(id,provider,event_id,event_type,signature_valid,payload_hash) VALUES('w2','provider','evt1','account.updated',1,?)", ("a" * 43,))

    def test_wallet_ledger_triggers_apply_atomically_and_protect_payout_reservations(self):
        # Simulate an existing database with the original trigger names already installed.
        self.db.executescript(LEGACY_LEDGER_MIGRATION.read_text(encoding="utf-8"))
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.db.executescript((ROOT / "migrations" / "0014_wallet_ledger_balance_enforcement.sql").read_text(encoding="utf-8"))
        trigger_names = {row[0] for row in self.db.execute(
            "SELECT name FROM sqlite_master WHERE type='trigger'"
        )}
        self.assertIn("trg_payment_wallet_ledger_payout_reserve_guard", trigger_names)
        self.db.execute("INSERT INTO wallets(id,user_id,currency) VALUES('wallet-1','user-1','EUR')")
        self.db.execute("""
            INSERT INTO payment_wallet_ledger
              (id,idempotency_key,user_id,entry_type,available_delta_cents,currency)
            VALUES('wallet-credit-1','wallet-credit-1','user-1','TEST_CREDIT',5000,'EUR')
        """)
        self.db.executescript((ROOT / "migrations" / "0015_payment_wallet_ledger_scope_guard.sql").read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO payout_requests(id,idempotency_key,wallet_id,user_id,amount_cents,currency,mode,provider,status) VALUES('payout-1','reserve-1','wallet-1','user-1',2500,'EUR','standard','psp_adapter','requested')")
        self.assertEqual(self.db.execute("SELECT available_cents,reserved_cents FROM wallets WHERE user_id='user-1'").fetchone(), (2500,2500))
        with self.assertRaisesRegex(sqlite3.IntegrityError, "PAYOUT_LEDGER_ATOMIC_INSERT_FAILED"):
            self.db.execute("INSERT INTO payout_requests(id,idempotency_key,wallet_id,user_id,amount_cents,currency,mode,provider,status) VALUES('payout-2','reserve-2','wallet-1','user-1',3000,'EUR','standard','psp_adapter','requested')")
        self.assertEqual(self.db.execute("SELECT available_cents,reserved_cents FROM wallets WHERE user_id='user-1'").fetchone(), (2500,2500))
        with self.assertRaisesRegex(sqlite3.IntegrityError, "PAYMENT_WALLET_LEDGER_ENTRY_NOT_AUTHORIZED"):
            self.db.execute("""
                INSERT INTO payment_wallet_ledger
                  (id,idempotency_key,user_id,entry_type,available_delta_cents,currency)
                VALUES('ledger-3','adjustment-1','user-1','MANUAL_ADJUSTMENT',-2501,'EUR')
            """)
        self.assertEqual(self.db.execute("SELECT available_cents,reserved_cents FROM wallets WHERE user_id='user-1'").fetchone(), (2500,2500))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE payment_wallet_ledger SET available_delta_cents=0 WHERE id='payout-ledger:payout-1'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("DELETE FROM payment_wallet_ledger WHERE id='payout-ledger:payout-1'")


    def test_wallet_ledger_rejects_free_form_entries_and_unbound_payout_reservations(self):
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.db.executescript((ROOT / "migrations" / "0014_wallet_ledger_balance_enforcement.sql").read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO wallets(id,user_id,currency) VALUES('wallet-scope','user-scope','EUR')")
        self.db.execute(
            "INSERT INTO payment_wallet_ledger(id,idempotency_key,user_id,entry_type,available_delta_cents,currency) VALUES(?,?,?,?,?,?)",
            ("wallet-scope-seed", "wallet-scope-seed", "user-scope", "LEGACY_OPENING", 5000, "EUR")
        )
        self.db.executescript((ROOT / "migrations" / "0015_payment_wallet_ledger_scope_guard.sql").read_text(encoding="utf-8"))
        for statement in (
            "INSERT INTO payment_wallet_ledger(id,idempotency_key,user_id,entry_type,available_delta_cents,currency) VALUES('free-credit','free-credit','user-scope','MANUAL_ADJUSTMENT',100000,'EUR')",
            "INSERT INTO payment_wallet_ledger(id,idempotency_key,payout_id,user_id,entry_type,available_delta_cents,reserved_delta_cents,currency) VALUES('forged-reserve','forged-reserve','missing-payout','user-scope','PAYOUT_RESERVED',-1000,1000,'EUR')",
        ):
            with self.subTest(statement=statement):
                with self.assertRaisesRegex(sqlite3.IntegrityError, "PAYMENT_WALLET_LEDGER_ENTRY_NOT_AUTHORIZED"):
                    self.db.execute(statement)
        self.assertEqual(self.db.execute("SELECT available_cents,reserved_cents FROM wallets WHERE id='wallet-scope'").fetchone(), (5000,0))
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM payment_wallet_ledger WHERE user_id='user-scope'").fetchone()[0], 1)

    def test_loyalty_idempotency_is_actor_scoped_and_retry_safe(self):
        # The operational base schema exists before this additive migration.
        self.db.execute("""
            CREATE TABLE loyalty_events (
              id TEXT PRIMARY KEY, client_id TEXT, company_id TEXT, event_type TEXT NOT NULL,
              points INTEGER NOT NULL DEFAULT 0, amount_cents INTEGER NOT NULL DEFAULT 0,
              metadata_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
        """)
        self.db.execute("""
            INSERT INTO loyalty_events(id,client_id,company_id,event_type,points)
            VALUES('legacy-event','client-1',NULL,'MANUAL',5)
        """)
        self.db.executescript(LOYALTY_IDEMPOTENCY_MIGRATION.read_text(encoding="utf-8"))
        self.db.execute("""
            CREATE TABLE loyalty_balances (
              id TEXT PRIMARY KEY, client_id TEXT, company_id TEXT, points INTEGER NOT NULL DEFAULT 0,
              tier TEXT NOT NULL DEFAULT 'STANDARD', updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
        """)
        insert_event = """
            INSERT INTO loyalty_events(id,client_id,company_id,event_type,points,amount_cents,actor_id,idempotency_key)
            VALUES(?,?,?,?,?,?,?,?)
            ON CONFLICT(actor_id,idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
        """
        self.db.execute(insert_event, ('event-1','client-1',None,'MANUAL',25,0,'manager-1','request-12345'))
        self.db.execute("""
            INSERT INTO loyalty_balances(id,client_id,company_id,points)
            SELECT 'balance-1','client-1',NULL,0
            WHERE EXISTS (SELECT 1 FROM loyalty_events WHERE id='event-1')
              AND NOT EXISTS (SELECT 1 FROM loyalty_balances WHERE client_id IS 'client-1' AND company_id IS NULL)
        """)
        self.db.execute("""
            UPDATE loyalty_balances SET points=points+25
            WHERE id=(SELECT id FROM loyalty_balances WHERE client_id IS 'client-1' AND company_id IS NULL LIMIT 1)
              AND EXISTS (SELECT 1 FROM loyalty_events WHERE id='event-1')
        """)
        # A retry with a different generated event ID cannot create a second event or credit.
        self.db.execute(insert_event, ('event-2','client-1',None,'MANUAL',25,0,'manager-1','request-12345'))
        self.db.execute("""
            UPDATE loyalty_balances SET points=points+25
            WHERE id=(SELECT id FROM loyalty_balances WHERE client_id IS 'client-1' AND company_id IS NULL LIMIT 1)
              AND EXISTS (SELECT 1 FROM loyalty_events WHERE id='event-2')
        """)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM loyalty_events WHERE actor_id='manager-1' AND idempotency_key='request-12345'").fetchone()[0], 1)
        self.assertEqual(self.db.execute("SELECT points FROM loyalty_balances WHERE id='balance-1'").fetchone()[0], 25)
        # Idempotency keys are scoped to the authenticated actor, not globally shared.
        self.db.execute(insert_event, ('event-3','client-1',None,'MANUAL',7,0,'manager-2','request-12345'))
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM loyalty_events WHERE idempotency_key='request-12345'").fetchone()[0], 2)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM loyalty_events WHERE id='legacy-event'").fetchone()[0], 1)


    def test_loyalty_balance_scope_index_is_null_safe_and_runtime_order_safe(self):
        # Runtime-first schema: the worker may have created the table and index before
        # the standalone migration is applied. 0008 must remain safe in either order.
        self.db.execute("""
            CREATE TABLE loyalty_balances (
              id TEXT PRIMARY KEY, client_id TEXT, company_id TEXT,
              points INTEGER NOT NULL DEFAULT 0, tier TEXT NOT NULL DEFAULT 'STANDARD',
              updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
        """)
        index_sql = """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_loyalty_balances_scope_unique
            ON loyalty_balances(COALESCE(client_id, X'00'), COALESCE(company_id, X'00'))
        """
        self.db.execute(index_sql)
        migration = LOYALTY_BALANCE_SCOPE_MIGRATION.read_text(encoding="utf-8")
        self.db.executescript(migration)
        self.db.executescript(migration)
        self.db.execute("INSERT INTO loyalty_balances(id,client_id,company_id,points) VALUES('b1','client-1',NULL,10)")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO loyalty_balances(id,client_id,company_id,points) VALUES('b2','client-1',NULL,99)")
        self.db.execute("INSERT INTO loyalty_balances(id,client_id,company_id,points) VALUES('b3','client-2',NULL,20)")
        self.db.execute("INSERT INTO loyalty_balances(id,client_id,company_id,points) VALUES('b4','client-1','company-1',30)")
        self.assertEqual(self.db.execute("SELECT points FROM loyalty_balances WHERE id='b1'").fetchone()[0], 10)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM loyalty_balances").fetchone()[0], 3)

    def test_loyalty_balance_scope_migration_fails_closed_on_legacy_duplicates(self):
        self.db.execute("""
            CREATE TABLE loyalty_balances (
              id TEXT PRIMARY KEY, client_id TEXT, company_id TEXT,
              points INTEGER NOT NULL DEFAULT 0, tier TEXT NOT NULL DEFAULT 'STANDARD',
              updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
        """)
        self.db.execute("INSERT INTO loyalty_balances(id,client_id,company_id,points) VALUES('dup-1','client-legacy',NULL,10)")
        self.db.execute("INSERT INTO loyalty_balances(id,client_id,company_id,points) VALUES('dup-2','client-legacy',NULL,25)")
        migration = LOYALTY_BALANCE_SCOPE_MIGRATION.read_text(encoding="utf-8")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.executescript(migration)
        self.assertEqual(
            self.db.execute("SELECT id,points FROM loyalty_balances ORDER BY id").fetchall(),
            [("dup-1", 10), ("dup-2", 25)]
        )
        self.assertIsNone(self.db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_loyalty_balances_scope_unique'"
        ).fetchone())


    def test_payment_onboarding_account_wallet_and_audit_rollback_together(self):
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.db.executescript((ROOT / "migrations" / "0014_wallet_ledger_balance_enforcement.sql").read_text(encoding="utf-8"))
        self.db.executescript((ROOT / "migrations" / "0016_payment_account_unverified_state_lock.sql").read_text(encoding="utf-8"))
        self.db.executescript("""
            CREATE TRIGGER reject_onboarding_audit
            BEFORE INSERT ON payment_audit
            WHEN NEW.event_type='PAYOUT_ACCOUNT_CREATED'
            BEGIN
              SELECT RAISE(ABORT,'ONBOARDING_AUDIT_WRITE_FAILED');
            END;
        """)
        self.db.execute("BEGIN")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "ONBOARDING_AUDIT_WRITE_FAILED"):
            self.db.execute(
                "INSERT INTO payment_accounts(id,user_id,provider,status,onboarding_status) VALUES('account-atomic','user-atomic','psp_adapter','pending','required')"
            )
            self.db.execute(
                "INSERT INTO wallets(id,user_id) VALUES('wallet-atomic','user-atomic')"
            )
            self.db.execute(
                "INSERT INTO payment_audit(id,event_type,user_id,result,metadata_json) VALUES('audit-atomic','PAYOUT_ACCOUNT_CREATED','user-atomic','OK','{}')"
            )
        self.db.rollback()
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM payment_accounts WHERE id='account-atomic'").fetchone()[0], 0)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM wallets WHERE id='wallet-atomic'").fetchone()[0], 0)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM payment_audit WHERE id='audit-atomic'").fetchone()[0], 0)


    def test_legacy_payment_accounts_are_preserved_and_quarantined_before_lock_is_restored(self):
        quarantine_migration = (ROOT / "migrations" / "0017_payment_account_legacy_quarantine.sql").read_text(encoding="utf-8")
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))
        self.db.execute(
            """INSERT INTO payment_accounts
               (id,user_id,provider,provider_account_id,status,onboarding_status,
                payouts_enabled,charges_enabled,currency,created_at,updated_at)
               VALUES('legacy-active','legacy-user','psp_adapter','acct_legacy',
                      'active','complete',1,1,'USD','2024-01-02','2024-02-03')"""
        )
        self.db.execute(
            "INSERT INTO payment_accounts(id,user_id,provider) VALUES('clean-pending','clean-user','psp_adapter')"
        )
        self.db.executescript((ROOT / "migrations" / "0016_payment_account_unverified_state_lock.sql").read_text(encoding="utf-8"))

        self.db.executescript(quarantine_migration)
        self.db.executescript(quarantine_migration)

        self.assertEqual(
            self.db.execute(
                """SELECT provider_account_id,status,onboarding_status,payouts_enabled,
                          charges_enabled,currency
                   FROM payment_accounts WHERE id='legacy-active'"""
            ).fetchone(),
            (None,"pending","required",0,0,"EUR")
        )
        self.assertEqual(
            self.db.execute(
                """SELECT user_id,provider,provider_account_id,prior_status,
                          prior_onboarding_status,prior_payouts_enabled,
                          prior_charges_enabled,prior_currency,prior_created_at,
                          prior_updated_at
                   FROM payment_account_legacy_quarantine WHERE account_id='legacy-active'"""
            ).fetchone(),
            ("legacy-user","psp_adapter","acct_legacy","active","complete",1,1,"USD","2024-01-02","2024-02-03")
        )
        self.assertEqual(
            self.db.execute("SELECT COUNT(*) FROM payment_account_legacy_quarantine").fetchone()[0],
            1
        )
        self.assertEqual(
            self.db.execute(
                "SELECT COUNT(*) FROM payment_account_legacy_quarantine WHERE account_id='clean-pending'"
            ).fetchone()[0],
            0
        )
        with self.assertRaisesRegex(sqlite3.IntegrityError, "PAYMENT_ACCOUNT_IMMUTABLE_UNTIL_VERIFIED_WEBHOOK"):
            self.db.execute("UPDATE payment_accounts SET payouts_enabled=1 WHERE id='legacy-active'")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "PAYMENT_ACCOUNT_QUARANTINE_APPEND_ONLY"):
            self.db.execute("UPDATE payment_account_legacy_quarantine SET prior_status='rewritten' WHERE account_id='legacy-active'")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "PAYMENT_ACCOUNT_QUARANTINE_APPEND_ONLY"):
            self.db.execute("DELETE FROM payment_account_legacy_quarantine WHERE account_id='legacy-active'")


    def test_mission_payment_and_audit_transaction_roll_back_together(self):
        # Mirrors the D1 batch transaction contract used by createMissionPayment:
        # if the mandatory audit insert fails, the payment insert must not survive.
        self.db.executescript("""
            CREATE TABLE mission_payment_atomicity_probe (
                id TEXT PRIMARY KEY,
                idempotency_key TEXT NOT NULL UNIQUE
            );
            CREATE TABLE mission_payment_audit_atomicity_probe (
                id TEXT PRIMARY KEY,
                payment_id TEXT NOT NULL
            );
            INSERT INTO mission_payment_audit_atomicity_probe(id, payment_id)
            VALUES ('forced-audit-collision', 'preexisting');
        """)

        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("BEGIN")
            try:
                self.db.execute(
                    "INSERT INTO mission_payment_atomicity_probe(id,idempotency_key) VALUES(?,?)",
                    ("payment-rollback", "idem-rollback"),
                )
                # Deliberately collide with an existing audit primary key.
                self.db.execute(
                    "INSERT INTO mission_payment_audit_atomicity_probe(id,payment_id) VALUES(?,?)",
                    ("forced-audit-collision", "payment-rollback"),
                )
                self.db.commit()
            except Exception:
                self.db.rollback()
                raise

        self.assertEqual(
            self.db.execute(
                "SELECT COUNT(*) FROM mission_payment_atomicity_probe WHERE id='payment-rollback'"
            ).fetchone()[0],
            0,
            "payment row must roll back when its mandatory audit insert fails",
        )
        self.assertEqual(
            self.db.execute(
                "SELECT payment_id FROM mission_payment_audit_atomicity_probe WHERE id='forced-audit-collision'"
            ).fetchone()[0],
            "preexisting",
            "the pre-existing audit row must remain unchanged",
        )

    def test_mission_payment_and_audit_commit_together(self):
        self.db.executescript("""
            CREATE TABLE mission_payment_atomicity_success (
                id TEXT PRIMARY KEY,
                idempotency_key TEXT NOT NULL UNIQUE
            );
            CREATE TABLE mission_payment_audit_atomicity_success (
                id TEXT PRIMARY KEY,
                payment_id TEXT NOT NULL
            );
        """)
        with self.db:
            self.db.execute(
                "INSERT INTO mission_payment_atomicity_success(id,idempotency_key) VALUES(?,?)",
                ("payment-ok", "idem-ok"),
            )
            self.db.execute(
                "INSERT INTO mission_payment_audit_atomicity_success(id,payment_id) VALUES(?,?)",
                ("audit-ok", "payment-ok"),
            )
        self.assertEqual(
            self.db.execute("SELECT COUNT(*) FROM mission_payment_atomicity_success WHERE id='payment-ok'").fetchone()[0],
            1,
        )
        self.assertEqual(
            self.db.execute("SELECT payment_id FROM mission_payment_audit_atomicity_success WHERE id='audit-ok'").fetchone()[0],
            "payment-ok",
        )



if __name__ == "__main__":
    unittest.main()
