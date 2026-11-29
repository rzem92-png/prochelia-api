import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assertPaymentSchemaReady } from "../src/index.js";

const TABLES=[
  "missions","payment_accounts","wallets","payment_transactions","payout_requests","payment_webhook_events",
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
  missions:["id","client_id","intervenant_id"],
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

function fakeD1({missingTables=[],missingColumns=[],missingIndexes=[],missingTriggers=[],weakenedIndexes=[],weakenedTriggers=[]}={}){
  const queries=[];
  let writes=0;
  const tables=TABLES.filter(x=>!missingTables.includes(x));
  const indexSql={
    idx_payment_tx_mission:"CREATE INDEX idx_payment_tx_mission ON payment_transactions(mission_id,created_at)",
    idx_payment_tx_intervenant:"CREATE INDEX idx_payment_tx_intervenant ON payment_transactions(intervenant_id,status,created_at)",
    idx_payout_user:"CREATE INDEX idx_payout_user ON payout_requests(user_id,status,requested_at)",
    idx_wallet_ledger_user_date:"CREATE INDEX idx_wallet_ledger_user_date ON payment_wallet_ledger(user_id,created_at)",
    idx_wallet_ledger_tx:"CREATE INDEX idx_wallet_ledger_tx ON payment_wallet_ledger(transaction_id)",
    idx_payment_webhook_claims_status_lease:"CREATE INDEX idx_payment_webhook_claims_status_lease ON payment_webhook_claims(status,lease_expires_at)",
    idx_webhook_settlement_transaction_once:"CREATE UNIQUE INDEX idx_webhook_settlement_transaction_once ON payment_webhook_settlements(transaction_id,settlement_type) WHERE transaction_id IS NOT NULL",
    idx_webhook_settlement_payout_once:"CREATE UNIQUE INDEX idx_webhook_settlement_payout_once ON payment_webhook_settlements(payout_id,settlement_type) WHERE payout_id IS NOT NULL",
    idx_webhook_settlements_unapplied:"CREATE INDEX idx_webhook_settlements_unapplied ON payment_webhook_settlements(applied,created_at)"
  };
  const triggerSql={
    trg_payment_wallet_ledger_require_wallet:"CREATE TRIGGER trg_payment_wallet_ledger_require_wallet BEFORE INSERT ON payment_wallet_ledger BEGIN SELECT RAISE(ABORT,'payment_wallet_not_found_or_currency_mismatch') WHERE NOT EXISTS (SELECT 1 FROM wallets WHERE user_id=NEW.user_id AND currency=NEW.currency); END",
    trg_payment_wallet_ledger_guard_balances:"CREATE TRIGGER trg_payment_wallet_ledger_guard_balances BEFORE INSERT ON payment_wallet_ledger BEGIN SELECT CASE WHEN typeof((SELECT available_cents FROM wallets WHERE user_id=NEW.user_id)+NEW.available_delta_cents) <> 'integer' OR typeof((SELECT pending_cents FROM wallets WHERE user_id=NEW.user_id)+NEW.pending_delta_cents) <> 'integer' OR typeof((SELECT reserved_cents FROM wallets WHERE user_id=NEW.user_id)+NEW.reserved_delta_cents) <> 'integer' OR typeof((SELECT paid_cents FROM wallets WHERE user_id=NEW.user_id)+NEW.paid_delta_cents) <> 'integer' THEN RAISE(ABORT,'payment_wallet_integer_overflow') WHEN (SELECT available_cents FROM wallets WHERE user_id=NEW.user_id)+NEW.available_delta_cents < 0 OR (SELECT pending_cents FROM wallets WHERE user_id=NEW.user_id)+NEW.pending_delta_cents < 0 OR (SELECT reserved_cents FROM wallets WHERE user_id=NEW.user_id)+NEW.reserved_delta_cents < 0 OR (SELECT paid_cents FROM wallets WHERE user_id=NEW.user_id)+NEW.paid_delta_cents < 0 THEN RAISE(ABORT,'payment_wallet_negative_balance') END; END",
    trg_payment_wallet_ledger_apply:"CREATE TRIGGER trg_payment_wallet_ledger_apply AFTER INSERT ON payment_wallet_ledger BEGIN UPDATE wallets SET available_cents=available_cents+NEW.available_delta_cents,pending_cents=pending_cents+NEW.pending_delta_cents,reserved_cents=reserved_cents+NEW.reserved_delta_cents,paid_cents=paid_cents+NEW.paid_delta_cents WHERE user_id=NEW.user_id; END",
    trg_payment_wallet_ledger_no_update:"CREATE TRIGGER trg_payment_wallet_ledger_no_update BEFORE UPDATE ON payment_wallet_ledger BEGIN SELECT RAISE(ABORT,'payment_wallet_ledger_immutable'); END",
    trg_payment_wallet_ledger_no_delete:"CREATE TRIGGER trg_payment_wallet_ledger_no_delete BEFORE DELETE ON payment_wallet_ledger BEGIN SELECT RAISE(ABORT,'payment_wallet_ledger_immutable'); END"
  };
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
            return {results:indexes.filter(x=>params.includes(x)).map(name=>({name,sql:weakenedIndexes.includes(name)?indexSql[name].replace("CREATE UNIQUE INDEX","CREATE INDEX").replace(/ WHERE .+$/,""):indexSql[name]}))};
          }
          if(sql.includes("sqlite_master")&&sql.includes("type='trigger'")){
            return {results:triggers.filter(x=>params.includes(x)).map(name=>({name,sql:weakenedTriggers.includes(name)?triggerSql[name].replace("payment_wallet_ledger_immutable","weakened_trigger"):triggerSql[name]}))};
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


test("same-named weakened SQL trigger/index definitions fail closed",async()=>{
  const db=fakeD1({weakenedTriggers:["trg_payment_wallet_ledger_no_delete"],weakenedIndexes:["idx_webhook_settlement_transaction_once"]});
  await assert.rejects(()=>assertPaymentSchemaReady({DB:db}),/PAYMENT_SCHEMA_NOT_MIGRATED/);
  assert.equal(db.writes,0);
});


test("payment status handler is read-only",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  const start=source.indexOf("async function paymentStatus(request, env) {");
  const end=source.indexOf("\nasync function createMissionPayment",start);
  assert.ok(start>=0 && end>start,"paymentStatus function boundaries must be found");
  const handler=source.slice(start,end);
  assert.doesNotMatch(handler,/\.run\(\)|INSERT INTO|UPDATE |DELETE FROM/i);
  assert.match(handler,/wallet\?\.currency\s*\|\|\s*[\x27\x22]EUR/);
  assert.match(handler,/Number\(wallet\?\.available_cents\s*\|\|\s*0\)/);
});


test("mission payment idempotency rejects changed request parameters",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  const start=source.indexOf("async function createMissionPayment(request, env) {");
  const end=source.indexOf("\nasync function finalizeMissionPayment",start);
  assert.ok(start>=0 && end>start,"createMissionPayment function boundaries must be found");
  const handler=source.slice(start,end);
  assert.match(handler,/old\.mission_id!==missionId/);
  assert.match(handler,/old\.client_id!==clientId/);
  assert.match(handler,/old\.intervenant_id!==intervenantId/);
  assert.match(handler,/Number\(old\.gross_cents\)!==gross/);
  assert.match(handler,/IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_REQUEST/);
});


test("outbox processor never falsely completes an unexecuted action",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  const start=source.indexOf("async function processActionOutbox(request, env) {");
  const end=source.indexOf("\nasync function executeOperationalCase",start);
  assert.ok(start>=0 && end>start,"outbox processor boundaries must be found");
  const handler=source.slice(start,end);
  assert.match(handler,/WAITING_EXECUTOR/);
  assert.match(handler,/No validated executor is registered/);
  assert.doesNotMatch(handler,/status='COMPLETED'/);
  assert.doesNotMatch(handler,/processed\.push\(\{[^}]*payload/);
});


test("automatic operational case closure has no business side effects",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  const start=source.indexOf("async function executeCaseBusinessAction(env, c, rec, actorId=null, automatic=false) {");
  const end=source.indexOf("\nasync function processActionOutbox",start);
  assert.ok(start>=0 && end>start,"business action executor boundaries must be found");
  const handler=source.slice(start,end);
  const guard=handler.indexOf("if (automatic)");
  const firstMutation=handler.search(/UPDATE missions|enqueueAction\(|PSP_REFUND_REVIEW/);
  assert.ok(guard>=0 && firstMutation>guard,"automatic guard must precede business effects");
  assert.match(handler,/AUTO_RESOLVE_NO_EXTERNAL_EFFECTS/);
  assert.match(handler,/CLOSED_WITHOUT_BUSINESS_MUTATION/);
});

test("non-manager operational cases require explicit manager review",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  const start=source.indexOf("async function createOperationalCase(request, env) {");
  const end=source.indexOf("\nasync function getTableColumns",start);
  assert.ok(start>=0 && end>start,"case creation boundaries must be found");
  const handler=source.slice(start,end);
  assert.match(handler,/gate\.auth\.user\.role==='gerante' \? baseRec/);
  assert.match(handler,/mode:'MANAGER_APPROVAL'/);
  assert.match(handler,/rec\.action==='AUTO_RESOLVE' && rec\.mode==='AUTO'/);
});


test("non-manager case requests cannot attach unbound entity or mission IDs",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  const start=source.indexOf("async function createOperationalCase(request, env) {");
  const end=source.indexOf("\nasync function getTableColumns",start);
  assert.ok(start>=0 && end>start,"case creation boundaries must be found");
  const handler=source.slice(start,end);
  assert.match(handler,/gate\.auth\.user\.role!=='gerante'/);
  assert.match(handler,/client_id','company_id','intervenant_id','mission_id/);
  assert.match(handler,/CASE_OWNERSHIP_BINDING_REQUIRED/);
});


test("backup status does not claim retention without enforcement evidence",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  const start=source.indexOf("async function backupStatus(env){");
  const end=source.indexOf("\nconst __procheliaNationalHandle",start);
  assert.ok(start>=0 && end>start,"backup status boundaries must be found");
  const handler=source.slice(start,end);
  assert.match(handler,/retentionDays:null/);
  assert.match(handler,/retentionPolicy:'NOT_VERIFIED'/);
  assert.doesNotMatch(handler,/retentionDays:90/);
});


test("rate-limit subject ignores untrusted X-Forwarded-For",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  const start=source.indexOf("async function productionSubjectHash(request, route){");
  const end=source.indexOf("\nasync function productionRateLimit",start);
  assert.ok(start>=0 && end>start,"rate-limit identity helper boundaries must be found");
  const helper=source.slice(start,end);
  assert.match(helper,/CF-Connecting-IP/);
  assert.doesNotMatch(helper,/headers\.get\(['\"]X-Forwarded-For['\"]\)/);
  assert.match(helper,/\| 'unknown'/);
});


test("mission payment idempotency key is bounded and character-restricted",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  const start=source.indexOf("async function createMissionPayment(request, env) {");
  const end=source.indexOf("\nasync function finalizeMissionPayment",start);
  assert.ok(start>=0 && end>start,"payment creation boundaries must be found");
  const handler=source.slice(start,end);
  assert.match(handler,/idem\.length>128/);
  assert.match(handler,/INVALID_IDEMPOTENCY_KEY/);
  assert.match(handler,/A-Za-z0-9\._:-/);
});


test("mission payment binds supplied participants to the mission record",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  const start=source.indexOf("async function createMissionPayment(request, env) {");
  const end=source.indexOf("\nasync function finalizeMissionPayment",start);
  assert.ok(start>=0 && end>start,"payment creation boundaries must be found");
  const handler=source.slice(start,end);
  assert.match(handler,/SELECT id,client_id,intervenant_id FROM missions WHERE id=\?/);
  assert.match(handler,/MISSION_NOT_FOUND/);
  assert.match(handler,/mission\.client_id!==clientId/);
  assert.match(handler,/mission\.intervenant_id!==intervenantId/);
  assert.match(handler,/MISSION_PARTICIPANTS_MISMATCH/);
});


test("payout idempotency keys are bounded and safe",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  const start=source.indexOf("async function payoutRequest(request, env) {");
  const end=source.indexOf("\nfunction constantTimeStringEqual",start);
  assert.ok(start>=0 && end>start,"payout request boundaries must be found");
  const handler=source.slice(start,end);
  assert.match(handler,/idem\.length > 128/);
  assert.match(handler,/A-Za-z0-9\._:-/);
});


test("mission payment rejects zero gross amount",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  const start=source.indexOf("async function createMissionPayment(request, env) {");
  const end=source.indexOf("\nasync function finalizeMissionPayment",start);
  assert.ok(start>=0 && end>start,"payment creation boundaries must be found");
  const handler=source.slice(start,end);
  assert.match(handler,/gross<=0/);
});
