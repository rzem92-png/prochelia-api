import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";

const source=await readFile(new URL("../src/index.js",import.meta.url),"utf8");
const processorMigration=await readFile(new URL("../migrations/0005_payment_processor_schema.sql",import.meta.url),"utf8");
const walletMigration=await readFile(new URL("../migrations/0004_atomic_wallet_ledger.sql",import.meta.url),"utf8");
const migration=await readFile(new URL("../migrations/0006_payment_webhook_idempotency.sql",import.meta.url),"utf8");
const fencingMigration=await readFile(new URL("../migrations/0007_payment_webhook_claim_fencing.sql",import.meta.url),"utf8");
const schema=[processorMigration,walletMigration,migration,fencingMigration].join("\n");

test("webhook claims have unique provider/event key and lease recovery fields",()=>{
  assert.match(schema,/CREATE TABLE IF NOT EXISTS payment_webhook_claims/);
  assert.match(schema,/PRIMARY KEY\s*\(provider,event_id\)/);
  assert.match(schema,/lease_expires_at TEXT NOT NULL/);
  assert.match(schema,/attempts INTEGER NOT NULL DEFAULT 1/);
  assert.match(schema,/payload_hash TEXT NOT NULL/);
  assert.match(schema,/claim_token TEXT/);
});

test("claim reservation is atomic and only reclaims failed or expired unprocessed claims",()=>{
  const helper=source.slice(source.indexOf("async function reserveWebhookClaim"),source.indexOf("async function paymentWebhook"));
  assert.match(helper,/INSERT INTO payment_webhook_claims/);
  assert.match(helper,/ON CONFLICT\(provider,event_id\) DO UPDATE/);
  assert.match(helper,/status='failed'/);
  assert.match(helper,/lease_expires_at<=CURRENT_TIMESTAMP/);
  assert.match(helper,/status<>'processed'/);
  assert.match(helper,/payment_webhook_claims\.payload_hash=excluded\.payload_hash/);
  assert.match(helper,/if\(result\.meta\?\.changes\)/);
});

test("same event id with different signed payload is rejected",()=>{
  const helper=source.slice(source.indexOf("async function reserveWebhookClaim"),source.indexOf("async function paymentWebhook"));
  assert.match(helper,/EVENT_ID_PAYLOAD_MISMATCH/);
  const handler=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("async function openPaymentDispute"));
  assert.match(handler,/WEBHOOK_EVENT_ID_REUSED/);
});

test("processed claims return duplicate and active claims fail closed",()=>{
  const helper=source.slice(source.indexOf("async function reserveWebhookClaim"),source.indexOf("async function paymentWebhook"));
  assert.match(helper,/status==='processed'/);
  assert.match(helper,/reason:'DUPLICATE'/);
  assert.match(helper,/reason:'CLAIM_BUSY'/);
  const handler=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("async function openPaymentDispute"));
  assert.match(handler,/WEBHOOK_PROCESSING_IN_PROGRESS/);
  assert.match(helper,/status==='processed'/);
});

test("claim completes only after processing event and audit statements",()=>{
  const handler=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("async function openPaymentDispute"));
  const processed=handler.indexOf("UPDATE payment_webhook_events SET processed=1");
  const claimDone=handler.indexOf("finalizeWebhookClaim(env,provider,eventId,claimToken)");
  const audit=handler.indexOf("PSP_WEBHOOK_PROCESSED");
  assert.ok(processed>=0&&audit>processed&&claimDone>audit);
});

test("payment settlement ledger is unique and credits only unapplied settlement rows",()=>{
  assert.match(schema,/CREATE TABLE IF NOT EXISTS payment_webhook_settlements/);
  assert.match(schema,/UNIQUE\(provider,event_id,settlement_type\)/);
  const handler=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("async function openPaymentDispute"));
  assert.match(handler,/INSERT OR IGNORE INTO payment_webhook_settlements/);
  assert.match(handler,/WHERE EXISTS\(SELECT 1 FROM payment_transactions WHERE id=\? AND status NOT IN \('paid','failed','refunded'\)\)/);
  assert.match(handler,/settlement_type='transaction_credit' AND applied=0/);
  assert.match(handler,/UPDATE payment_webhook_settlements SET applied=1/);
  assert.match(handler,/await env\.DB\.batch\(/);
});

test("payout finalization is batch-atomic and guarded by unique settlement",()=>{
  const handler=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("async function openPaymentDispute"));
  assert.ok(handler.includes("const settlementType='payout_'+newStatus"));
  assert.ok(handler.includes("INSERT OR IGNORE INTO payment_webhook_settlements"));
  assert.ok(handler.includes("UPDATE payout_requests SET status=?"));
  assert.ok(handler.includes("INSERT INTO payment_wallet_ledger(id,idempotency_key,payout_id,user_id,entry_type,available_delta_cents,pending_delta_cents,reserved_delta_cents,paid_delta_cents,currency,metadata_json)"));
  assert.ok(handler.includes("reserved_delta_cents"));
  assert.doesNotMatch(handler,/UPDATE wallets SET reserved_cents=reserved_cents-/);
  assert.ok(handler.includes("reserved_cents>=?"));
  assert.ok(handler.includes("settlement_type=? AND applied=0)"));
  assert.ok(handler.includes("await env.DB.batch(["));
});

test("settlements are unique per transaction and payout transition",()=>{
  assert.match(schema,/idx_webhook_settlement_transaction_once/);
  assert.match(schema,/ON payment_webhook_settlements\(transaction_id,settlement_type\)/);
  assert.match(schema,/idx_webhook_settlement_payout_once/);
  assert.match(schema,/ON payment_webhook_settlements\(payout_id,settlement_type\)/);
});

test("settlement payload checks enforce amount, currency, and provider binding",()=>{
  const handler=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("async function openPaymentDispute"));
  for(const guard of ["PAYMENT_AMOUNT_MISMATCH","PAYMENT_CURRENCY_MISMATCH","PAYMENT_PROVIDER_MISMATCH","PAYMENT_WALLET_MISSING","PAYMENT_WALLET_OWNER_MISMATCH","PAYMENT_WALLET_CURRENCY_MISMATCH","PAYMENT_NET_AMOUNT_INVALID","PAYOUT_AMOUNT_MISMATCH","PAYOUT_CURRENCY_MISMATCH","PAYOUT_PROVIDER_MISMATCH","PAYOUT_WALLET_OWNER_MISMATCH","PAYOUT_WALLET_MISSING","PAYOUT_AMOUNT_INVALID","PAYOUT_RESERVED_BALANCE_INSUFFICIENT"]) assert.ok(handler.includes(guard),guard);
});
test("status transitions require the unapplied settlement row",()=>{
  const handler=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("async function openPaymentDispute"));
  assert.ok(handler.includes("settlement_type='transaction_credit' AND applied=0"));
  assert.ok(handler.includes("WHERE provider=? AND event_id=? AND settlement_type=? AND applied=0)"));
  assert.ok(handler.includes("JOIN wallets w ON w.id=p.wallet_id AND w.user_id=p.user_id"));
  assert.ok(handler.includes("WHERE provider=? AND event_id=? AND settlement_type=? AND applied=0"));
});

test("processing failures release the claim to a retryable state",()=>{
  const handler=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("async function openPaymentDispute"));
  assert.match(handler,/status='failed',last_error/);
  assert.match(handler,/WEBHOOK_PROCESSING_FAILED/);
  assert.match(handler,/UPDATE payment_webhook_events SET processed=0/);
  assert.ok(handler.indexOf('PSP_WEBHOOK_PROCESSED')<handler.indexOf('finalizeWebhookClaim(env,provider,eventId,claimToken)'));
});

test("reviewed migration mirrors runtime claim and settlement schema",()=>{
  for(const table of ["payment_webhook_claims","payment_webhook_settlements"]) assert.ok(migration.includes(table));
  for(const index of ["idx_webhook_settlement_transaction_once","idx_webhook_settlement_payout_once"]) assert.ok(migration.includes(index));
  assert.match(migration,/PRIMARY KEY\s*\(provider,event_id\)/);
  assert.match(migration,/UNIQUE\s*\(provider,event_id,settlement_type\)/);
  assert.match(migration,/WHERE transaction_id IS NOT NULL/);
  assert.match(migration,/WHERE payout_id IS NOT NULL/);
});

test("HMAC signature comparison avoids direct string equality",()=>{
  const compare=source.slice(source.indexOf("function constantTimeStringEqual"),source.indexOf("export async function verifyWebhookSignature"));
  assert.match(compare,/difference\s*\|=\s*actual\.charCodeAt\(i\)\s*\^\s*expected\.charCodeAt\(i\)/);
  const verifier=source.slice(source.indexOf("export async function verifyWebhookSignature"),source.indexOf("export function requiresAtomicFinancialSettlement"));
  assert.match(verifier,/constantTimeStringEqual\(supplied,\s*base64url\(mac\)\)/);
  assert.doesNotMatch(verifier,/signature===expected/);
});

test("webhook fails closed when migration schema is absent and performs no request-time DDL",()=>{
  const helper=source.slice(source.indexOf("export async function assertPaymentSchemaReady"),source.indexOf("async function reserveWebhookClaim"));
  assert.match(helper,/sqlite_master/);
  assert.match(helper,/PAYMENT_SCHEMA_NOT_MIGRATED/);
  const handler=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("async function openPaymentDispute"));
  assert.match(handler,/assertPaymentWebhookSchema\(env\)/);
  assert.doesNotMatch(handler,/ensurePaymentSchema\(env\)/);
});
test("payout finalization rejects insufficient reserved balance",()=>{
  const handler=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("async function openPaymentDispute"));
  assert.match(handler,/reserved_cents/);
  assert.match(handler,/PAYOUT_RESERVED_BALANCE_INSUFFICIENT/);
});

test("paid transaction refund event fails closed until reversal ledger exists",()=>{
  const handler=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("async function openPaymentDispute"));
  assert.match(handler,/if\(type==='payment_refunded'\) throw new Error\(tx\.status==='paid'\?'REFUND_REVERSAL_NOT_IMPLEMENTED':'REFUND_REQUIRES_PAID_TRANSACTION'\)/);
  assert.match(handler,/REFUND_REVERSAL_NOT_IMPLEMENTED/);
});
test("payment status transition and settlement are guarded by the unapplied ledger row",()=>{
  const handler=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("async function openPaymentDispute"));
  assert.match(handler,/settlement_type='transaction_credit' AND applied=0/);
  assert.match(handler,/UPDATE payment_webhook_settlements SET applied=1/);
});
test("payout settlement requires wallet owner match and unapplied ledger row",()=>{
  const handler=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("async function openPaymentDispute"));
  assert.match(handler,/JOIN wallets w ON w\.id=p\.wallet_id AND w\.user_id=p\.user_id/);
  assert.match(handler,/settlement_type=\? AND applied=0/);
});

test("webhooks with unknown transaction or payout references fail for retry",()=>{
  const handler=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("async function openPaymentDispute"));
  assert.match(handler,/if\(!tx\) throw new Error\('PAYMENT_TRANSACTION_NOT_FOUND'\)/);
  assert.match(handler,/if\(!payout\) throw new Error\('PAYOUT_REQUEST_NOT_FOUND'\)/);
});

test("claim ownership token fences lease-reclaimed workers",()=>{
  const helper=source.slice(source.indexOf("async function reserveWebhookClaim"),source.indexOf("async function paymentWebhook"));
  assert.match(helper,/claim_token=excluded\.claim_token/);
  assert.match(helper,/row\?\.claim_token!==token/);
  assert.match(helper,/claim_token=\? AND status='processing' AND lease_expires_at>CURRENT_TIMESTAMP/);
  assert.match(helper,/finalizeWebhookClaim/);
  const handler=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("async function openPaymentDispute"));
  assert.match(handler,/const claimToken=claim\.token/);
  assert.match(handler,/WEBHOOK_CLAIM_FENCED/);
  assert.match(handler,/status='processing' AND claim_token=\?/);
  assert.match(handler,/WHERE provider=\? AND event_id=\? AND claim_token=\? AND status='processing' AND lease_expires_at>CURRENT_TIMESTAMP/);
});
test("transaction and payout ledger writes are fenced by current claim token",()=>{
  const handler=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("async function openPaymentDispute"));
  const fence="claim_token=? AND status='processing' AND lease_expires_at>CURRENT_TIMESTAMP";
  assert.ok(handler.split(fence).length>=8,"expected all transaction/payout writes to include fencing predicate");
  assert.match(handler,/UPDATE payment_webhook_events SET processed=1[^;]*claim_token=\?/);
  assert.match(handler,/UPDATE payment_webhook_events SET processed=0[^;]*claim_token=\?/);
});
test("migration adds the fencing column without request-time DDL",()=>{
  assert.match(fencingMigration,/ALTER TABLE payment_webhook_claims ADD COLUMN claim_token TEXT/);
  const helper=source.slice(source.indexOf("export async function assertPaymentSchemaReady"),source.indexOf("async function reserveWebhookClaim"));
  assert.match(helper,/PRAGMA table_info\(payment_webhook_claims\)/);
  assert.match(helper,/claim_token/);
});

test("SQLite fencing integration: stale owner cannot reserve settlement or finalize claim",()=>{
  const db=new DatabaseSync(":memory:");
  db.exec(migration);
  db.exec(fencingMigration);
  const ownerA="worker-a-token",ownerB="worker-b-token";
  db.prepare(`INSERT INTO payment_webhook_claims(provider,event_id,payload_hash,status,attempts,lease_expires_at,claim_token)
    VALUES('stripe','evt-fence','sha','processing',1,datetime('now','+5 minutes'),?)`).run(ownerA);
  db.prepare("UPDATE payment_webhook_claims SET lease_expires_at=datetime('now','-1 minute') WHERE provider='stripe' AND event_id='evt-fence'").run();
  const reserveB=db.prepare(`INSERT INTO payment_webhook_claims(provider,event_id,payload_hash,status,attempts,lease_expires_at,claim_token)
    VALUES('stripe','evt-fence','sha','processing',1,datetime('now','+5 minutes'),?)
    ON CONFLICT(provider,event_id) DO UPDATE SET status='processing',attempts=payment_webhook_claims.attempts+1,
    lease_expires_at=excluded.lease_expires_at,claim_token=excluded.claim_token
    WHERE payment_webhook_claims.payload_hash=excluded.payload_hash AND
    (payment_webhook_claims.status='failed' OR (payment_webhook_claims.status<>'processed' AND payment_webhook_claims.lease_expires_at<=CURRENT_TIMESTAMP))`);
  assert.equal(Number(reserveB.run(ownerB).changes),1);
  const insertSettlement=db.prepare(`INSERT OR IGNORE INTO payment_webhook_settlements(id,provider,event_id,transaction_id,settlement_type,user_id,amount_cents)
    SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM payment_webhook_claims WHERE provider=? AND event_id=? AND claim_token=? AND status='processing' AND lease_expires_at>CURRENT_TIMESTAMP)`);
  assert.equal(Number(insertSettlement.run("s-a","stripe","evt-fence","tx-a","transaction_credit","u-a",1000,"stripe","evt-fence",ownerA).changes),0);
  assert.equal(Number(insertSettlement.run("s-b","stripe","evt-fence","tx-a","transaction_credit","u-a",1000,"stripe","evt-fence",ownerB).changes),1);
  const staleFinalize=db.prepare(`UPDATE payment_webhook_claims SET status='processed' WHERE provider='stripe' AND event_id='evt-fence' AND claim_token=? AND status='processing' AND lease_expires_at>CURRENT_TIMESTAMP`);
  assert.equal(Number(staleFinalize.run(ownerA).changes),0);
  assert.equal(db.prepare("SELECT claim_token FROM payment_webhook_claims WHERE provider='stripe' AND event_id='evt-fence'").get().claim_token,ownerB);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM payment_webhook_settlements").get().n,1);
  db.close();
});

test("webhook provider identity is bound to configured PSP, not payload",()=>{
  const handler=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("async function openPaymentDispute"));
  assert.match(handler,/const provider=paymentProvider\(env\), eventProvider=clean\(event\?\.provider\)/);
  assert.match(handler,/eventProvider && eventProvider!==provider/);
  assert.match(handler,/WEBHOOK_PROVIDER_MISMATCH/);
});
test("payout terminal settlement checks reserved balance in all atomic writes",()=>{
  const handler=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("async function openPaymentDispute"));
  assert.match(handler,/JOIN wallets w ON w\.id=p\.wallet_id AND w\.user_id=p\.user_id AND w\.currency=p\.currency WHERE p\.id=\? AND p\.status NOT IN \('completed','failed','canceled'\) AND w\.reserved_cents>=\?/);
  assert.match(handler,/AND reserved_cents>=\?/);
  assert.match(handler,/EXISTS\(SELECT 1 FROM wallets WHERE id=\? AND user_id=\? AND currency=\? AND reserved_cents>=\?\)/);
});

test("unsupported webhook types are acknowledged without D1 and financial types require references",()=>{
  const handler=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("async function openPaymentDispute"));
  assert.match(handler,/transactionEventTypes=new Set/);
  assert.match(handler,/payoutEventTypes=new Set/);
  assert.match(handler,/ignored:true,event_type:type/);
  assert.match(handler,/INVALID_TRANSACTION_REFERENCE/);
  assert.match(handler,/INVALID_PAYOUT_REFERENCE/);
});

test("transaction settlement SQL binds wallet identity and currency in every credit guard",()=>{
  const handler=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("async function openPaymentDispute"));
  assert.match(handler,/SELECT \* FROM wallets WHERE user_id=\? AND currency=\? LIMIT 1/);
  assert.match(handler,/EXISTS\(SELECT 1 FROM wallets WHERE id=\? AND user_id=\? AND currency=\?\)/);
  assert.match(handler,/EXISTS\(SELECT 1 FROM payment_transactions WHERE id=\? AND status='paid'\)/);
  assert.match(handler,/INSERT INTO payment_wallet_ledger\(id,idempotency_key,transaction_id,user_id,entry_type,available_delta_cents,pending_delta_cents,reserved_delta_cents,paid_delta_cents,currency,metadata_json\)/);
  assert.match(handler,/EXISTS\(SELECT 1 FROM payment_transactions WHERE id=\? AND status='paid'\)/);
  assert.doesNotMatch(handler,/UPDATE wallets SET available_cents=available_cents\+/);
});

test("financial event references cannot cross transaction and payout families",()=>{
  const handler=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("async function openPaymentDispute"));
  assert.match(handler,/transactionEventTypes\.has\(type\)&&\(!preTxId\|\|prePayoutId\)/);
  assert.match(handler,/payoutEventTypes\.has\(type\)&&\(!prePayoutId\|\|preTxId\)/);
});

test("refund events never mutate status until reversal ledger exists",()=>{
  const handler=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("async function openPaymentDispute"));
  assert.match(handler,/if\(type==='payment_refunded'\) throw new Error\(tx\.status==='paid'\?'REFUND_REVERSAL_NOT_IMPLEMENTED':'REFUND_REQUIRES_PAID_TRANSACTION'\)/);
});

test("SQLite integration: webhook credits use immutable wallet ledger and wallet identity",()=>{
  const handler=source.slice(source.indexOf("async function paymentWebhook"),source.indexOf("async function openPaymentDispute"));
  const sqlFromLine=(marker)=>{
    const line=handler.split("\n").find(x=>x.includes(marker));
    assert.ok(line,marker);
    const m=line.match(/prepare\(\`([^\`]+)\`\)/);
    assert.ok(m,"extract SQL for "+marker);
    return m[1];
  };
  const insertSettlementSql=sqlFromLine("INSERT OR IGNORE INTO payment_webhook_settlements(id,provider,event_id,transaction_id");
  const txSql=sqlFromLine("UPDATE payment_transactions SET status=?,provider_payment_id=COALESCE");
  const ledgerSql=sqlFromLine("INSERT INTO payment_wallet_ledger(id,idempotency_key,transaction_id,user_id,entry_type");
  const applySql=sqlFromLine("UPDATE payment_webhook_settlements SET applied=1,applied_at=CURRENT_TIMESTAMP WHERE provider=? AND event_id=? AND settlement_type='transaction_credit'");
  const db=new DatabaseSync(":memory:");
  db.exec(walletMigration);db.exec(migration);db.exec(fencingMigration);
  db.exec("CREATE TABLE payment_transactions(id TEXT PRIMARY KEY,status TEXT,intervenant_id TEXT,currency TEXT,provider_payment_id TEXT,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);");
  db.exec("INSERT INTO wallets(id,user_id,currency,available_cents) VALUES('wallet-a','user-a','EUR',50);");
  db.exec("INSERT INTO payment_transactions VALUES('tx-a','pending','user-a','EUR',NULL,CURRENT_TIMESTAMP);");
  db.prepare("INSERT INTO payment_webhook_claims(provider,event_id,payload_hash,status,attempts,lease_expires_at,claim_token) VALUES(?,?,?,?,1,datetime('now','+5 minutes'),?)").run("stripe","evt-a","hash-a","processing","token-a");
  db.exec("BEGIN");
  assert.equal(Number(db.prepare(insertSettlementSql).run("settle-a","stripe","evt-a","tx-a","transaction_credit","user-a",1000,"tx-a","wallet-a","user-a","EUR","stripe","evt-a","token-a").changes),1);
  assert.equal(Number(db.prepare(txSql).run("paid",null,"tx-a","stripe","evt-a","wallet-a","user-a","EUR","stripe","evt-a","token-a").changes),1);
  assert.equal(Number(db.prepare(ledgerSql).run("ledger-a","webhook:ledger-key","tx-a","user-a","PSP_PAYMENT_CREDIT",1000,"EUR",JSON.stringify({provider:"stripe",event_id:"evt-a",event_type:"payment_succeeded"}),"stripe","evt-a","tx-a","wallet-a","user-a","EUR","stripe","evt-a","token-a").changes),1);
  assert.equal(Number(db.prepare(applySql).run("stripe","evt-a","webhook:ledger-key","tx-a","user-a",1000,"EUR","wallet-a","user-a","EUR","tx-a","stripe","evt-a","token-a").changes),1);
  db.exec("COMMIT");
  assert.equal(db.prepare("SELECT available_cents FROM wallets WHERE id='wallet-a'").get().available_cents,1050);
  assert.equal(db.prepare("SELECT status FROM payment_transactions WHERE id='tx-a'").get().status,"paid");
  assert.equal(db.prepare("SELECT applied FROM payment_webhook_settlements WHERE event_id='evt-a'").get().applied,1);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM payment_wallet_ledger WHERE transaction_id='tx-a'").get().n,1);
  assert.equal(Number(db.prepare(ledgerSql).run("ledger-replay","webhook:ledger-key","tx-a","user-a","PSP_PAYMENT_CREDIT",1000,"EUR",JSON.stringify({provider:"stripe",event_id:"evt-a",event_type:"payment_succeeded"}),"stripe","evt-a","tx-a","wallet-a","user-a","EUR","stripe","evt-a","token-a").changes),0);
  assert.throws(()=>db.prepare("UPDATE payment_wallet_ledger SET metadata_json='{}' WHERE transaction_id='tx-a'").run(),/PAYMENT_WALLET_LEDGER_IMMUTABLE/);
  assert.throws(()=>db.prepare("DELETE FROM payment_wallet_ledger WHERE transaction_id='tx-a'").run(),/PAYMENT_WALLET_LEDGER_IMMUTABLE/);

  db.exec("INSERT INTO wallets(id,user_id,currency,available_cents) VALUES('wallet-b','different-user','USD',7);");
  db.exec("INSERT INTO payment_transactions VALUES('tx-b','pending','user-b','EUR',NULL,CURRENT_TIMESTAMP);");
  db.prepare("INSERT INTO payment_webhook_claims(provider,event_id,payload_hash,status,attempts,lease_expires_at,claim_token) VALUES(?,?,?,?,1,datetime('now','+5 minutes'),?)").run("stripe","evt-b","hash-b","processing","token-b");
  assert.equal(Number(db.prepare(insertSettlementSql).run("settle-b","stripe","evt-b","tx-b","transaction_credit","user-b",500,"tx-b","wallet-b","user-b","EUR","stripe","evt-b","token-b").changes),0);
  assert.equal(Number(db.prepare(txSql).run("paid",null,"tx-b","stripe","evt-b","wallet-b","user-b","EUR","stripe","evt-b","token-b").changes),0);
  assert.equal(Number(db.prepare(ledgerSql).run("ledger-b","webhook:ledger-key-b","tx-b","user-b","PSP_PAYMENT_CREDIT",500,"EUR",JSON.stringify({provider:"stripe",event_id:"evt-b",event_type:"payment_succeeded"}),"stripe","evt-b","tx-b","wallet-b","user-b","EUR","stripe","evt-b","token-b").changes),0);
  assert.equal(Number(db.prepare(applySql).run("stripe","evt-b","webhook:ledger-key-b","tx-b","user-b",500,"EUR","wallet-b","user-b","EUR","tx-b","stripe","evt-b","token-b").changes),0);
  assert.equal(db.prepare("SELECT status FROM payment_transactions WHERE id='tx-b'").get().status,"pending");
  assert.equal(db.prepare("SELECT available_cents FROM wallets WHERE id='wallet-b'").get().available_cents,7);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM payment_webhook_settlements WHERE event_id='evt-b'").get().n,0);
  db.close();
});
test("webhook schema gate requires immutable wallet-ledger table and triggers",()=>{
  const helper=source.slice(source.indexOf("async function assertPaymentWebhookSchema"),source.indexOf("async function reserveWebhookClaim"));
  assert.match(helper,/payment_wallet_ledger/);
  for(const trigger of ["trg_payment_wallet_ledger_require_wallet","trg_payment_wallet_ledger_guard_balances","trg_payment_wallet_ledger_apply","trg_payment_wallet_ledger_no_update","trg_payment_wallet_ledger_no_delete"]) assert.ok(helper.includes(trigger),trigger);
});
