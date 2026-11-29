import test from "node:test";
import assert from "node:assert/strict";
import { assertPaymentSchemaReady } from "../src/index.js";

const TABLES=[
  "payment_accounts","wallets","payment_transactions","payout_requests","payment_webhook_events",
  "payment_webhook_claims","payment_webhook_settlements","payment_disputes","payment_reconciliation",
  "payment_audit","payment_wallet_ledger"
];
const INDEXES=[
  "idx_payment_tx_mission","idx_payment_tx_intervenant","idx_payout_user",
  "idx_wallet_ledger_user_date","idx_wallet_ledger_tx","idx_payment_webhook_claims_status_lease",
  "idx_webhook_settlement_transaction_once","idx_webhook_settlement_payout_once","idx_webhook_settlements_unapplied"
];
const TRIGGERS=[
  "trg_payment_wallet_ledger_require_wallet","trg_payment_wallet_ledger_guard_balances",
  "trg_payment_wallet_ledger_apply","trg_payment_wallet_ledger_no_update","trg_payment_wallet_ledger_no_delete"
];
const COLUMNS={
  payment_accounts:["id","user_id","provider","provider_account_id","status","onboarding_status","payouts_enabled","charges_enabled","currency","created_at","updated_at"],
  wallets:["id","user_id","currency","available_cents","pending_cents","paid_cents","reserved_cents","created_at","updated_at"],
  payment_transactions:["id","idempotency_key","mission_id","client_id","intervenant_id","type","status","gross_cents","commission_cents","provider_fee_cents","refund_cents","net_intervenant_cents","currency","provider","provider_payment_id","provider_payout_id","reason","metadata_json","created_at","updated_at"],
  payout_requests:["id","idempotency_key","wallet_id","user_id","amount_cents","currency","mode","status","provider","provider_payout_id","failure_code","failure_message","requested_at","completed_at","updated_at"],
  payment_webhook_events:["id","provider","event_id","event_type","signature_valid","processed","payload_hash","received_at","processed_at"],
  payment_webhook_claims:["provider","event_id","payload_hash","status","attempts","lease_expires_at","claim_token","last_error","created_at","updated_at","processed_at"],
  payment_webhook_settlements:["id","provider","event_id","transaction_id","payout_id","settlement_type","user_id","amount_cents","applied","created_at","applied_at"],
  payment_disputes:["id","mission_id","transaction_id","client_id","intervenant_id","status","reason","amount_cents","resolution","resolved_at","created_at","updated_at"],
  payment_reconciliation:["id","provider","external_id","internal_transaction_id","internal_payout_id","amount_cents","currency","status","checked_at"],
  payment_audit:["id","event_type","transaction_id","payout_id","mission_id","user_id","result","metadata_json","created_at"],
  payment_wallet_ledger:["id","idempotency_key","transaction_id","payout_id","user_id","entry_type","available_delta_cents","pending_delta_cents","reserved_delta_cents","paid_delta_cents","currency","metadata_json","created_at"]
};

function fakeD1({missingTables=[],missingColumns=[],missingIndexes=[],missingTriggers=[]}={}){
  const queries=[];
  let writes=0;
  const tables=TABLES.filter(x=>!missingTables.includes(x));
  const indexes=INDEXES.filter(x=>!missingIndexes.includes(x));
  const triggers=TRIGGERS.filter(x=>!missingTriggers.includes(x));
  return {
    queries,
    get writes(){return writes;},
    prepare(sql){
      let params=[];
      const statement={
        bind(...values){params=values;return statement;},
        async all(){
          queries.push(sql);
          if(sql.includes("sqlite_master")&&sql.includes("type='table'")){
            return {results:tables.filter(x=>params.includes(x)).map(name=>({name}))};
          }
          if(sql.includes("sqlite_master")&&sql.includes("type='index'")){
            return {results:indexes.filter(x=>params.includes(x)).map(name=>({name}))};
          }
          if(sql.includes("sqlite_master")&&sql.includes("type='trigger'")){
            return {results:triggers.filter(x=>params.includes(x)).map(name=>({name}))};
          }
          const m=sql.match(/^PRAGMA table_info\(([^)]+)\)$/);
          if(m){
            const table=m[1];
            return {results:(COLUMNS[table]||[]).filter(x=>!missingColumns.includes(table+"."+x)).map(name=>({name}))};
          }
          throw new Error("Unexpected read query: "+sql);
        },
        async run(){writes++;throw new Error("WRITE_FORBIDDEN");},
        async first(){throw new Error("Unexpected first() call");}
      };
      return statement;
    }
  };
}

test("payment schema readiness requires D1 and is read-only",async()=>{
  await assert.rejects(()=>assertPaymentSchemaReady({}),/DATABASE_REQUIRED/);
  const db=fakeD1();
  assert.deepEqual(await assertPaymentSchemaReady({DB:db}),{ok:true});
  assert.equal(db.writes,0);
  assert.ok(db.queries.every(sql=>/^(SELECT|PRAGMA)\b/i.test(sql.trim())));
  assert.doesNotMatch(db.queries.join("\n"),/CREATE|INSERT|UPDATE|DELETE/i);
});

test("missing payment tables fail closed without schema creation",async()=>{
  const db=fakeD1({missingTables:["payment_webhook_claims","payment_webhook_settlements"]});
  await assert.rejects(()=>assertPaymentSchemaReady({DB:db}),/PAYMENT_SCHEMA_NOT_MIGRATED/);
  assert.equal(db.writes,0);
});

test("missing claim token or payment columns fail closed",async()=>{
  const db=fakeD1({missingColumns:["payment_webhook_claims.claim_token","payment_transactions.net_intervenant_cents","payment_transactions.metadata_json","wallets.updated_at"]});
  await assert.rejects(()=>assertPaymentSchemaReady({DB:db}),/PAYMENT_SCHEMA_NOT_MIGRATED/);
  assert.equal(db.writes,0);
});

test("missing immutable ledger trigger or settlement index fails closed",async()=>{
  const db=fakeD1({missingTriggers:["trg_payment_wallet_ledger_no_delete"],missingIndexes:["idx_webhook_settlement_transaction_once"]});
  await assert.rejects(()=>assertPaymentSchemaReady({DB:db}),/PAYMENT_SCHEMA_NOT_MIGRATED/);
  assert.equal(db.writes,0);
});
