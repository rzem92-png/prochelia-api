import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "migrations"
DB = sqlite3.connect(":memory:")
DB.execute("PRAGMA foreign_keys = ON")

for path in sorted(MIGRATIONS.glob("*.sql")):
    # Seed a legacy opening balance before the new ledger-scope guard is installed.
    if path.name == "0015_payment_wallet_ledger_scope_guard.sql":
        continue
    DB.executescript(path.read_text(encoding="utf-8"))

# Expected payment schema objects exist.
expected = {
    "wallets", "payment_wallet_ledger", "payment_accounts",
    "payment_transactions", "payout_requests", "payment_webhook_events",
    "payment_disputes", "payment_reconciliation", "payment_audit",
}
actual = {row[0] for row in DB.execute("SELECT name FROM sqlite_master WHERE type='table'")}
assert expected <= actual, f"Missing payment tables: {sorted(expected - actual)}"

# Existing opening balances must be reconciled before the ledger-scope guard is installed.
DB.execute("INSERT INTO wallets(id,user_id) VALUES('w1','u1')")
DB.execute("""
    INSERT INTO payment_wallet_ledger
      (id,idempotency_key,user_id,entry_type,available_delta_cents)
    VALUES('l1','idem-1','u1','LEGACY_OPENING',2500)
""")
assert DB.execute("SELECT available_cents FROM wallets WHERE user_id='u1'").fetchone()[0] == 2500
DB.executescript((MIGRATIONS / "0015_payment_wallet_ledger_scope_guard.sql").read_text(encoding="utf-8"))

# A legitimate payout request creates its reservation ledger entry atomically.
DB.execute("""
    INSERT INTO payout_requests
      (id,idempotency_key,wallet_id,user_id,amount_cents,currency,mode,provider,status)
    VALUES('p1','payout-idem-1','w1','u1',1000,'EUR','standard','psp_adapter','requested')
""")
assert DB.execute("SELECT available_cents,reserved_cents FROM wallets WHERE user_id='u1'").fetchone() == (1500,1000)
ledger_id = DB.execute("SELECT id FROM payment_wallet_ledger WHERE payout_id='p1'").fetchone()[0]
assert ledger_id == "payout-ledger:p1"

# Arbitrary ledger events and unbound reservations cannot create money.
for sql in (
    "INSERT INTO payment_wallet_ledger(id,idempotency_key,user_id,entry_type,available_delta_cents) VALUES('free','free','u1','MANUAL_ADJUSTMENT',100000)",
    "INSERT INTO payment_wallet_ledger(id,idempotency_key,payout_id,user_id,entry_type,available_delta_cents,reserved_delta_cents) VALUES('fake','fake','missing','u1','PAYOUT_RESERVED',-100,100)"
):
    try:
        DB.execute(sql)
        raise AssertionError("unauthorized ledger entry unexpectedly accepted")
    except sqlite3.IntegrityError:
        pass

# Ledger rows remain immutable.
try:
    DB.execute(f"UPDATE payment_wallet_ledger SET available_delta_cents=0 WHERE id='{ledger_id}'")
    raise AssertionError("ledger update unexpectedly accepted")
except sqlite3.IntegrityError:
    pass

try:
    DB.execute(f"DELETE FROM payment_wallet_ledger WHERE id='{ledger_id}'")
    raise AssertionError("ledger delete unexpectedly accepted")
except sqlite3.IntegrityError:
    pass

# Protected balances cannot go negative via an unauthorized release.
try:
    DB.execute("""
        INSERT INTO payment_wallet_ledger
          (id,idempotency_key,user_id,entry_type,reserved_delta_cents)
        VALUES('l3','idem-3','u1','INVALID_RELEASE',-1)
    """)
    raise AssertionError("negative reserved balance unexpectedly accepted")
except sqlite3.IntegrityError:
    pass

# PSP event deduplication.
DB.execute("INSERT INTO payment_webhook_events(id,provider,event_id,event_type,signature_valid,payload_hash) VALUES('e1','psp','evt-1','account.updated',1,?)", ("a" * 43,))
assert DB.execute("SELECT processed FROM payment_webhook_events WHERE id='e1'").fetchone()[0] == 1
assert DB.execute("SELECT COUNT(*) FROM payment_audit WHERE id='psp-webhook:psp:evt-1' AND result='OK'").fetchone()[0] == 1
try:
    DB.execute("INSERT INTO payment_webhook_events(id,provider,event_id,event_type,signature_valid,payload_hash) VALUES('e2','psp','evt-1','account.updated',1,?)", ("a" * 43,))
    raise AssertionError("duplicate PSP event unexpectedly accepted")
except sqlite3.IntegrityError:
    pass


# Finance workspace entries are immutable accounting evidence.
assert DB.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name='trg_finance_workspace_entries_no_update'").fetchone()[0] == 1
assert DB.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name='trg_finance_workspace_entries_no_delete'").fetchone()[0] == 1
DB.execute("""
    INSERT INTO finance_workspace_entries(id,user_id,role,entry_type,direction,amount_cents,currency)
    VALUES('finance-entry-1','finance-user','FINANCE','MANUAL_ADJUSTMENT','IN',1250,'EUR')
""")
for statement in (
    "UPDATE finance_workspace_entries SET amount_cents=1 WHERE id='finance-entry-1'",
    "DELETE FROM finance_workspace_entries WHERE id='finance-entry-1'",
):
    try:
        DB.execute(statement)
        raise AssertionError("finance workspace ledger mutation unexpectedly accepted")
    except sqlite3.IntegrityError as exc:
        assert "FINANCE_WORKSPACE_ENTRY_APPEND_ONLY" in str(exc)
assert DB.execute("SELECT amount_cents FROM finance_workspace_entries WHERE id='finance-entry-1'").fetchone()[0] == 1250

print(f"PASS: {len(list(MIGRATIONS.glob('*.sql')))} migrations; payment schema, atomic ledger, immutability and idempotency verified.")
