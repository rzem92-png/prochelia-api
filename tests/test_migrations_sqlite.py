import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "migrations"
DB = sqlite3.connect(":memory:")
DB.execute("PRAGMA foreign_keys = ON")

for path in sorted(MIGRATIONS.glob("*.sql")):
    DB.executescript(path.read_text(encoding="utf-8"))

# Expected payment schema objects exist.
expected = {
    "wallets", "payment_wallet_ledger", "payment_accounts",
    "payment_transactions", "payout_requests", "payment_webhook_events",
    "payment_disputes", "payment_reconciliation", "payment_audit",
    "payment_webhook_claims", "payment_webhook_settlements",
}
actual = {row[0] for row in DB.execute("SELECT name FROM sqlite_master WHERE type='table'")}
assert expected <= actual, f"Missing payment tables: {sorted(expected - actual)}"
assert "claim_token" in {row[1] for row in DB.execute("PRAGMA table_info(payment_webhook_claims)")}, "claim fencing column missing"

# Verify the definitions actually installed in SQLite, not merely object names.
def sql_object(kind, name):
    row = DB.execute("SELECT sql FROM sqlite_master WHERE type=? AND name=?", (kind, name)).fetchone()
    assert row and row[0], f"Missing SQL definition for {kind}:{name}"
    return " ".join(row[0].lower().split())

trigger_contracts = {
    "trg_payment_wallet_ledger_require_wallet": [
        "before insert on payment_wallet_ledger", "not exists",
        "where user_id=new.user_id and currency=new.currency",
        "payment_wallet_not_found_or_currency_mismatch",
    ],
    "trg_payment_wallet_ledger_guard_balances": [
        "before insert on payment_wallet_ledger", "payment_wallet_integer_overflow",
        "payment_wallet_negative_protected_balance", "pending_delta_cents",
        "reserved_delta_cents", "paid_delta_cents",
    ],
    "trg_payment_wallet_ledger_apply": [
        "after insert on payment_wallet_ledger", "update wallets set",
        "available_cents=available_cents+new.available_delta_cents",
        "pending_cents=pending_cents+new.pending_delta_cents",
        "reserved_cents=reserved_cents+new.reserved_delta_cents",
        "paid_cents=paid_cents+new.paid_delta_cents", "where user_id=new.user_id",
    ],
    "trg_payment_wallet_ledger_no_update": [
        "before update on payment_wallet_ledger", "payment_wallet_ledger_immutable",
    ],
    "trg_payment_wallet_ledger_no_delete": [
        "before delete on payment_wallet_ledger", "payment_wallet_ledger_immutable",
    ],
}
for name, fragments in trigger_contracts.items():
    definition = sql_object("trigger", name)
    assert all(fragment in definition for fragment in fragments), f"Weakened trigger definition: {name}"

index_contracts = {
    "idx_webhook_settlement_transaction_once": [
        "create unique index", "on payment_webhook_settlements(transaction_id,settlement_type)",
        "where transaction_id is not null",
    ],
    "idx_webhook_settlement_payout_once": [
        "create unique index", "on payment_webhook_settlements(payout_id,settlement_type)",
        "where payout_id is not null",
    ],
    "idx_payment_webhook_claims_status_lease": [
        "on payment_webhook_claims(status,lease_expires_at)",
    ],
    "idx_webhook_settlements_unapplied": [
        "on payment_webhook_settlements(applied,created_at)",
    ],
}
for name, fragments in index_contracts.items():
    definition = sql_object("index", name)
    assert all(fragment in definition for fragment in fragments), f"Weakened index definition: {name}"

# Lease reclaim fences a stale worker: it cannot create a settlement or finalize the claim.
DB.execute("""
    INSERT INTO payment_webhook_claims(provider,event_id,payload_hash,status,attempts,lease_expires_at,claim_token)
    VALUES('psp','evt-fence','hash','processing',1,datetime('now','+5 minutes'),'owner-a')
""")
DB.execute("UPDATE payment_webhook_claims SET lease_expires_at=datetime('now','-1 minute') WHERE provider='psp' AND event_id='evt-fence'")
DB.execute("""
    INSERT INTO payment_webhook_claims(provider,event_id,payload_hash,status,attempts,lease_expires_at,claim_token)
    VALUES('psp','evt-fence','hash','processing',1,datetime('now','+5 minutes'),'owner-b')
    ON CONFLICT(provider,event_id) DO UPDATE SET status='processing',
      attempts=payment_webhook_claims.attempts+1,lease_expires_at=excluded.lease_expires_at,
      claim_token=excluded.claim_token
    WHERE payment_webhook_claims.payload_hash=excluded.payload_hash AND
      (payment_webhook_claims.status='failed' OR
       (payment_webhook_claims.status<>'processed' AND payment_webhook_claims.lease_expires_at<=CURRENT_TIMESTAMP))
""")
stale_settlement = DB.execute("""
    INSERT OR IGNORE INTO payment_webhook_settlements
      (id,provider,event_id,transaction_id,settlement_type,user_id,amount_cents)
    SELECT ?,?,?,?,?,?,? WHERE EXISTS(
      SELECT 1 FROM payment_webhook_claims WHERE provider=? AND event_id=?
        AND claim_token=? AND status='processing' AND lease_expires_at>CURRENT_TIMESTAMP)
""", ("stale-s","psp","evt-fence","tx-fence","transaction_credit","u-fence",2500,"psp","evt-fence","owner-a"))
assert stale_settlement.rowcount == 0, "stale worker settlement was accepted"
current_settlement = DB.execute("""
    INSERT OR IGNORE INTO payment_webhook_settlements
      (id,provider,event_id,transaction_id,settlement_type,user_id,amount_cents)
    SELECT ?,?,?,?,?,?,? WHERE EXISTS(
      SELECT 1 FROM payment_webhook_claims WHERE provider=? AND event_id=?
        AND claim_token=? AND status='processing' AND lease_expires_at>CURRENT_TIMESTAMP)
""", ("current-s","psp","evt-fence","tx-fence","transaction_credit","u-fence",2500,"psp","evt-fence","owner-b"))
assert current_settlement.rowcount == 1
stale_finalize = DB.execute("""
    UPDATE payment_webhook_claims SET status='processed'
    WHERE provider='psp' AND event_id='evt-fence' AND claim_token='owner-a'
      AND status='processing' AND lease_expires_at>CURRENT_TIMESTAMP
""")
assert stale_finalize.rowcount == 0, "stale worker finalized the claim"

# Payout settlement is fail-closed for insufficient reserve and atomic when sufficient.
DB.execute("INSERT INTO wallets(id,user_id,currency,reserved_cents) VALUES('wfence','ufence','EUR',500)")
DB.execute("""INSERT INTO payout_requests(id,idempotency_key,wallet_id,user_id,amount_cents,currency,status)
    VALUES('pfence','payout-fence-idem','wfence','ufence',1000,'EUR','requested')""")
DB.execute("""INSERT INTO payment_webhook_claims(provider,event_id,payload_hash,status,attempts,lease_expires_at,claim_token)
    VALUES('psp','evt-payout-fence','hash','processing',1,datetime('now','+5 minutes'),'payout-owner')""")
payout_insert_sql = """
    INSERT OR IGNORE INTO payment_webhook_settlements
      (id,provider,event_id,payout_id,settlement_type,user_id,amount_cents)
    SELECT ?,?,?,?,?,?,? WHERE EXISTS(
      SELECT 1 FROM payout_requests p JOIN wallets w ON w.id=p.wallet_id AND w.user_id=p.user_id
      WHERE p.id=? AND p.status NOT IN ('completed','failed','canceled') AND w.reserved_cents>=?)
      AND EXISTS(SELECT 1 FROM payment_webhook_claims WHERE provider=? AND event_id=?
        AND claim_token=? AND status='processing' AND lease_expires_at>CURRENT_TIMESTAMP)
"""
assert DB.execute(payout_insert_sql,("payout-s1","psp","evt-payout-fence","pfence","payout_completed","ufence",1000,"pfence",1000,"psp","evt-payout-fence","payout-owner")).rowcount == 0
DB.execute("UPDATE wallets SET reserved_cents=1500 WHERE id='wfence'")
assert DB.execute(payout_insert_sql,("payout-s2","psp","evt-payout-fence","pfence","payout_completed","ufence",1000,"pfence",1000,"psp","evt-payout-fence","payout-owner")).rowcount == 1
payout_status = DB.execute("""
    UPDATE payout_requests SET status='completed'
    WHERE id='pfence' AND status='requested'
      AND EXISTS(SELECT 1 FROM payment_webhook_settlements WHERE provider='psp'
        AND event_id='evt-payout-fence' AND settlement_type='payout_completed' AND applied=0)
      AND EXISTS(SELECT 1 FROM wallets WHERE id='wfence' AND reserved_cents>=1000)
      AND EXISTS(SELECT 1 FROM payment_webhook_claims WHERE provider='psp'
        AND event_id='evt-payout-fence' AND claim_token='payout-owner'
        AND status='processing' AND lease_expires_at>CURRENT_TIMESTAMP)
""")
assert payout_status.rowcount == 1
wallet_release = DB.execute("""
    UPDATE wallets SET reserved_cents=reserved_cents-1000,paid_cents=paid_cents+1000
    WHERE id='wfence' AND reserved_cents>=1000
      AND EXISTS(SELECT 1 FROM payment_webhook_settlements WHERE provider='psp'
        AND event_id='evt-payout-fence' AND settlement_type='payout_completed' AND applied=0)
""")
assert wallet_release.rowcount == 1
assert DB.execute("""
    UPDATE payment_webhook_settlements SET applied=1
    WHERE provider='psp' AND event_id='evt-payout-fence' AND settlement_type='payout_completed'
      AND applied=0
""").rowcount == 1
assert DB.execute("SELECT status FROM payout_requests WHERE id='pfence'").fetchone()[0] == "completed"
assert DB.execute("SELECT reserved_cents,paid_cents FROM wallets WHERE id='wfence'").fetchone() == (500,1000)

# Ledger writes atomically update wallet balances.
DB.execute("INSERT INTO wallets(id,user_id) VALUES('w1','u1')")
DB.execute("""
    INSERT INTO payment_wallet_ledger
      (id,idempotency_key,user_id,entry_type,available_delta_cents)
    VALUES('l1','idem-1','u1','TEST_CREDIT',2500)
""")
assert DB.execute("SELECT available_cents FROM wallets WHERE user_id='u1'").fetchone()[0] == 2500

# Idempotency and append-only protections.
try:
    DB.execute("""
        INSERT INTO payment_wallet_ledger
          (id,idempotency_key,user_id,entry_type,available_delta_cents)
        VALUES('l2','idem-1','u1','DUPLICATE',100)
    """)
    raise AssertionError("duplicate ledger idempotency key unexpectedly accepted")
except sqlite3.IntegrityError:
    pass

try:
    DB.execute("UPDATE payment_wallet_ledger SET available_delta_cents=0 WHERE id='l1'")
    raise AssertionError("ledger update unexpectedly accepted")
except sqlite3.IntegrityError:
    pass

try:
    DB.execute("DELETE FROM payment_wallet_ledger WHERE id='l1'")
    raise AssertionError("ledger delete unexpectedly accepted")
except sqlite3.IntegrityError:
    pass

# Protected balances cannot go negative.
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
DB.execute("INSERT INTO payment_webhook_events(id,provider,event_id,event_type) VALUES('e1','psp','evt-1','payment.succeeded')")
try:
    DB.execute("INSERT INTO payment_webhook_events(id,provider,event_id,event_type) VALUES('e2','psp','evt-1','payment.succeeded')")
    raise AssertionError("duplicate PSP event unexpectedly accepted")
except sqlite3.IntegrityError:
    pass

print(f"PASS: {len(list(MIGRATIONS.glob('*.sql')))} migrations; payment schema, atomic ledger, immutability and idempotency verified.")
