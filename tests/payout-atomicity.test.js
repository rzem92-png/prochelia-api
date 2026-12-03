import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { reservePayoutAtomically } from "../src/index.js";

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

test("payout reservation batches request, ledger movement and mandatory audit atomically", async () => {
  const DB = fakeDb([{meta:{changes:1}},{meta:{changes:1}},{meta:{changes:1}}]);
  const result = await reservePayoutAtomically({DB}, {
    payoutId:"payout-1",idempotencyKey:"idem-1",walletId:"wallet-1",userId:"user-1",
    amountCents:2500,mode:"standard",provider:"psp_adapter"
  });
  assert.deepEqual(result,{ok:true,reason:null});
  assert.equal(DB.calls.length,3);
  assert.match(DB.calls[0].sql,/INSERT INTO payout_requests/);
  assert.match(DB.calls[0].sql,/available_cents>=\?/);
  assert.match(DB.calls[1].sql,/INSERT INTO payment_wallet_ledger/);
  assert.match(DB.calls[1].sql,/PAYOUT_RESERVED/);
  assert.match(DB.calls[1].sql,/available_delta_cents/);
  assert.match(DB.calls[1].sql,/reserved_delta_cents/);
  assert.doesNotMatch(DB.calls[1].sql,/NOT EXISTS \(SELECT 1 FROM payment_wallet_ledger/);
  assert.match(DB.calls[2].sql,/INSERT INTO payment_audit/);
  assert.doesNotMatch(DB.calls[2].sql,/INSERT OR IGNORE/);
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


test("runtime payment schema installs the same non-negative available-balance trigger as the migration", () => {
  const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
  const start = source.indexOf("async function ensurePaymentSchema(env)");
  const end = source.indexOf("\\nexport async function reservePayoutAtomically", start);
  assert.notEqual(start, -1, "ensurePaymentSchema must exist");
  assert.notEqual(end, -1, "runtime schema boundary must exist");
  const schema = source.slice(start, end);
  assert.match(schema, /trg_payment_wallet_ledger_available_balance_guard/);
  assert.match(schema, /PAYMENT_WALLET_NEGATIVE_AVAILABLE_BALANCE/);
  assert.match(schema, /available_cents\+NEW\\.available_delta_cents>=0/);
});
