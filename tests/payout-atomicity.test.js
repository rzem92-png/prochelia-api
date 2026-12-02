import test from "node:test";
import assert from "node:assert/strict";
import { reservePayoutAtomically } from "../src/index.js";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
const walletMigration=await readFile(new URL("../migrations/0004_atomic_wallet_ledger.sql",import.meta.url),"utf8");

function fakeDb(results) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return { bind(...values) { return { sql, values }; } };
    },
    async batch(statements) {
      calls.push(...statements);
      return results;
    }
  };
}

test("payout reservation batches insert, conditional debit and audit atomically", async () => {
  const DB = fakeDb([{meta:{changes:1}},{meta:{changes:1}},{meta:{changes:1}}]);
  const result = await reservePayoutAtomically({DB}, {
    payoutId:"payout-1",idempotencyKey:"idem-1",walletId:"wallet-1",userId:"user-1",
    amountCents:2500,mode:"standard",provider:"psp_adapter"
  });
  assert.deepEqual(result,{ok:true,reason:null});
  assert.equal(DB.calls.length,3);
  assert.match(DB.calls[0].sql,/NOT EXISTS \(SELECT 1 FROM payout_requests WHERE idempotency_key=\?/);
  assert.match(DB.calls[1].sql,/INSERT INTO payment_wallet_ledger/);
  assert.match(DB.calls[1].sql,/available_cents>=\?/);
  assert.match(DB.calls[1].sql,/EXISTS \(SELECT 1 FROM payout_requests/);
  assert.match(DB.calls[1].sql,/reserved_delta_cents/);
  assert.doesNotMatch(DB.calls[1].sql,/UPDATE wallets/);
  assert.match(DB.calls[2].sql,/INSERT INTO payment_audit/);
});

test("payout reservation fails closed when conditional insert or debit changes no row", async () => {
  const DB = fakeDb([{meta:{changes:0}},{meta:{changes:0}},{meta:{changes:0}}]);
  const result = await reservePayoutAtomically({DB}, {
    payoutId:"payout-2",idempotencyKey:"idem-2",walletId:"wallet-2",userId:"user-2",
    amountCents:1000,mode:"express",provider:"psp_adapter"
  });
  assert.deepEqual(result,{ok:false,reason:"NOT_RESERVED"});
});

test("invalid payout input never reaches the database", async () => {
  const DB = fakeDb([]);
  const result = await reservePayoutAtomically({DB}, {
    payoutId:"payout-3",idempotencyKey:"idem-3",walletId:"wallet-3",userId:"user-3",
    amountCents:0,mode:"standard",provider:"psp_adapter"
  });
  assert.deepEqual(result,{ok:false,reason:"INVALID_INPUT"});
  assert.equal(DB.calls.length,0);
});

test("SQLite integration: payout reservation moves funds through immutable ledger trigger",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec(walletMigration);
  db.exec(`CREATE TABLE payout_requests(id TEXT PRIMARY KEY,idempotency_key TEXT UNIQUE,wallet_id TEXT,user_id TEXT,amount_cents INTEGER,currency TEXT,mode TEXT,provider TEXT,status TEXT);`);
  db.exec(`CREATE TABLE payment_audit(id TEXT PRIMARY KEY,event_type TEXT,transaction_id TEXT,payout_id TEXT,mission_id TEXT,user_id TEXT,result TEXT,metadata_json TEXT);`);
  db.exec("INSERT INTO wallets(id,user_id,currency,available_cents) VALUES('w1','u1','EUR',5000);");
  const DB={
    prepare(sql){return{bind(...values){return{sql,values}}};},
    async batch(statements){db.exec("BEGIN");try{const results=statements.map(s=>({meta:{changes:Number(db.prepare(s.sql).run(...s.values).changes)}}));db.exec("COMMIT");return results;}catch(error){db.exec("ROLLBACK");throw error;}}
  };
  const env={DB};
  const first=await reservePayoutAtomically(env,{payoutId:"p1",idempotencyKey:"reserve-1",walletId:"w1",userId:"u1",amountCents:2500,mode:"standard",provider:"psp"});
  assert.deepEqual(first,{ok:true,reason:null});
  assert.equal(db.prepare("SELECT available_cents,reserved_cents FROM wallets WHERE id='w1'").get().available_cents,2500);
  assert.equal(db.prepare("SELECT available_cents,reserved_cents FROM wallets WHERE id='w1'").get().reserved_cents,2500);
  assert.equal(db.prepare("SELECT entry_type,available_delta_cents,reserved_delta_cents FROM payment_wallet_ledger WHERE payout_id='p1'").get().entry_type,"PAYOUT_RESERVE");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM payment_audit WHERE payout_id='p1'").get().n,1);
  const replay=await reservePayoutAtomically(env,{payoutId:"p1-replay",idempotencyKey:"reserve-1",walletId:"w1",userId:"u1",amountCents:2500,mode:"standard",provider:"psp"});
  assert.deepEqual(replay,{ok:false,reason:"NOT_RESERVED"});
  assert.equal(db.prepare("SELECT COUNT(*) n FROM payout_requests WHERE idempotency_key='reserve-1'").get().n,1);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM payment_wallet_ledger WHERE idempotency_key='payout-reserve:reserve-1'").get().n,1);
  assert.equal(db.prepare("SELECT available_cents,reserved_cents FROM wallets WHERE id='w1'").get().available_cents,2500);
  db.exec("INSERT INTO wallets(id,user_id,currency,available_cents) VALUES('w2','u2','EUR',500);");
  const insufficient=await reservePayoutAtomically(env,{payoutId:"p2",idempotencyKey:"reserve-2",walletId:"w2",userId:"u2",amountCents:700,mode:"express",provider:"psp"});
  assert.deepEqual(insufficient,{ok:false,reason:"NOT_RESERVED"});
  assert.equal(db.prepare("SELECT COUNT(*) n FROM payout_requests WHERE id='p2'").get().n,0);
  assert.equal(db.prepare("SELECT available_cents,reserved_cents FROM wallets WHERE id='w2'").get().available_cents,500);
  assert.throws(()=>db.prepare("DELETE FROM payment_wallet_ledger WHERE payout_id='p1'").run(),/PAYMENT_WALLET_LEDGER_IMMUTABLE/);
  db.close();
});
