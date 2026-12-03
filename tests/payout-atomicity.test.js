import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { reservePayoutAtomically } from "../src/index.js";

function fakeDb({changes=1,error=null}={}) {
  const calls=[];
  return {
    calls,
    prepare(sql) {
      return {
        sql,
        values:[],
        bind(...values) { this.values=values; return this; },
        async run() {
          calls.push({sql:this.sql,values:this.values});
          if(error) throw error;
          return {meta:{changes}};
        }
      };
    },
    async batch() { throw new Error("MULTI_STATEMENT_BATCH_FORBIDDEN"); }
  };
}

test("payout reservation is one conditional INSERT; trigger owns ledger and audit atomically", async () => {
  const DB=fakeDb({changes:1});
  const result=await reservePayoutAtomically({DB},{
    payoutId:"payout-1",idempotencyKey:"idem-1",walletId:"wallet-1",userId:"user-1",
    amountCents:2500,mode:"standard",provider:"psp_adapter"
  });
  assert.deepEqual(result,{ok:true,reason:null});
  assert.equal(DB.calls.length,1);
  assert.match(DB.calls[0].sql,/INSERT INTO payout_requests/);
  assert.match(DB.calls[0].sql,/FROM wallets w/);
  assert.match(DB.calls[0].sql,/available_cents>=\?/);
  assert.match(DB.calls[0].sql,/NOT EXISTS \(SELECT 1 FROM payout_requests/);
  assert.deepEqual(DB.calls[0].values,[
    "payout-1","idem-1","wallet-1","user-1",2500,"standard","psp_adapter",
    "wallet-1","user-1",2500,"idem-1"
  ]);
});

test("zero-row conditional insert fails closed and creates no child statements",async()=>{
  const DB=fakeDb({changes:0});
  const result=await reservePayoutAtomically({DB},{
    payoutId:"payout-2",idempotencyKey:"idem-2",walletId:"wallet-2",userId:"user-2",
    amountCents:1000,mode:"express",provider:"psp_adapter"
  });
  assert.deepEqual(result,{ok:false,reason:"NOT_RESERVED"});
  assert.equal(DB.calls.length,1);
});

test("trigger abort is surfaced as atomic failure",async()=>{
  const DB=fakeDb({error:new Error("PAYOUT_LEDGER_ATOMIC_INSERT_FAILED")});
  const result=await reservePayoutAtomically({DB},{
    payoutId:"payout-3",idempotencyKey:"idem-3",walletId:"wallet-3",userId:"user-3",
    amountCents:1000,mode:"standard",provider:"psp_adapter"
  });
  assert.deepEqual(result,{ok:false,reason:"ATOMIC_RESERVATION_FAILED"});
  assert.equal(DB.calls.length,1);
});

test("invalid payout input never reaches the database",async()=>{
  const DB=fakeDb();
  const result=await reservePayoutAtomically({DB},{
    payoutId:"payout-4",idempotencyKey:"idem-4",walletId:"wallet-4",userId:"user-4",
    amountCents:0,mode:"standard",provider:"psp_adapter"
  });
  assert.deepEqual(result,{ok:false,reason:"INVALID_INPUT"});
  assert.equal(DB.calls.length,0);
});

test("runtime and migration both install the atomic payout ledger/audit trigger",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  const migration=readFileSync(new URL("../migrations/0005_payment_runtime_schema.sql",import.meta.url),"utf8");
  for(const schema of [source,migration]){
    assert.match(schema,/trg_payout_request_atomic_ledger_audit/);
    assert.match(schema,/PAYOUT_LEDGER_ATOMIC_INSERT_FAILED/);
    assert.match(schema,/PAYOUT_AUDIT_ATOMIC_INSERT_FAILED/);
    assert.match(schema,/PAYOUT_RESERVED/);
    assert.match(schema,/PAYOUT_REQUESTED/);
  }
});
