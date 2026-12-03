import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");

function bodyOf(name,nextMarker){
  const start=source.indexOf(`async function ${name}(`);
  const end=source.indexOf(nextMarker,start+1);
  assert.notEqual(start,-1,`${name} exists`);
  assert.notEqual(end,-1,`boundary after ${name} exists`);
  return source.slice(start,end);
}

test("dispute request is a single conditional insert with actor-bound ownership",()=>{
  const body=bodyOf("openPaymentDispute","async function paymentAdminResolve");
  assert.match(body,/INSERT INTO payment_disputes/);
  assert.match(body,/FROM payment_transactions tx/);
  assert.match(body,/tx\.status='paid'/);
  assert.match(body,/(\?='gerante' OR EXISTS \([\s\S]*FROM clients dispute_client[\s\S]*dispute_client\.id=tx\.client_id AND dispute_client\.user_id=\?[\s\S]*\)\))/);
  assert.match(body,/opened_by_user_id/);
  assert.doesNotMatch(body,/DB\.batch/);
  assert.doesNotMatch(body,/UPDATE payment_transactions/);
});

test("runtime payment_disputes DDL includes the actor column required by its triggers",()=>{
  const runtime=bodyOf("ensurePaymentSchema","function moneyCents");
  const table=runtime.match(/CREATE TABLE IF NOT EXISTS payment_disputes \(([\s\S]*?)\n    \)`/);
  assert.ok(table,"runtime payment_disputes table DDL exists");
  assert.match(table[1],/\bopened_by_user_id\s+TEXT\b/);
});

test("runtime payment accounts stay pending until a verified PSP flow exists",()=>{
  const runtime=bodyOf("ensurePaymentSchema","function moneyCents");
  assert.match(runtime,/trg_payment_account_pending_only_insert/);
  assert.match(runtime,/trg_payment_account_no_update/);
  assert.match(runtime,/trg_payment_account_no_delete/);
  assert.match(runtime,/PAYMENT_ACCOUNT_REQUIRES_VERIFIED_PROVIDER_FLOW/);
  assert.match(runtime,/PAYMENT_ACCOUNT_IMMUTABLE_UNTIL_VERIFIED_WEBHOOK/);
  const migration=readFileSync(new URL("../migrations/0016_payment_account_unverified_state_lock.sql",import.meta.url),"utf8");
  assert.match(migration,/BEFORE INSERT ON payment_accounts/);
  assert.match(migration,/BEFORE UPDATE ON payment_accounts/);
  assert.match(migration,/BEFORE DELETE ON payment_accounts/);
  const accountCreate=bodyOf("paymentOnboard","async function paymentStatus");
  assert.match(accountCreate,/PROVIDER_ACCOUNT_ID_NOT_ACCEPTED/);
});

test("runtime wallet ledger rejects free-form entries and unbound payout reservations",()=>{
  const runtime=bodyOf("ensurePaymentSchema","function moneyCents");
  assert.match(runtime,/trg_payment_wallet_ledger_scope_guard/);
  assert.match(runtime,/PAYMENT_WALLET_LEDGER_ENTRY_NOT_AUTHORIZED/);
  assert.match(runtime,/NEW\.entry_type='PAYOUT_RESERVED'/);
  assert.match(runtime,/NEW\.idempotency_key='payout-reserve:'\|\|p\.idempotency_key/);
  const migration=readFileSync(new URL("../migrations/0015_payment_wallet_ledger_scope_guard.sql",import.meta.url),"utf8");
  assert.match(migration,/BEFORE INSERT ON payment_wallet_ledger/);
  assert.match(migration,/PAYMENT_WALLET_LEDGER_ENTRY_NOT_AUTHORIZED/);
  assert.match(migration,/p\.status='requested'/);
});

test("runtime wallet balances are bound to immutable ledger sums",()=>{
  const runtime=bodyOf("ensurePaymentSchema","function moneyCents");
  assert.match(runtime,/trg_wallet_initial_balance_zero/);
  assert.match(runtime,/trg_wallet_balance_ledger_only/);
  assert.match(runtime,/trg_wallet_no_delete/);
  assert.match(runtime,/PAYMENT_WALLET_BALANCE_LEDGER_MISMATCH/);
  assert.match(runtime,/SUM\(available_delta_cents\)/);
  assert.match(runtime,/SUM\(reserved_delta_cents\)/);
  const migration=readFileSync(new URL("../migrations/0014_wallet_ledger_balance_enforcement.sql",import.meta.url),"utf8");
  assert.match(migration,/BEFORE INSERT ON wallets/);
  assert.match(migration,/BEFORE UPDATE ON wallets/);
  assert.match(migration,/BEFORE DELETE ON wallets/);
});

test("runtime payment audit is append-only",()=>{
  const runtime=bodyOf("ensurePaymentSchema","function moneyCents");
  assert.match(runtime,/trg_payment_audit_no_update/);
  assert.match(runtime,/trg_payment_audit_no_delete/);
  assert.match(runtime,/PAYMENT_AUDIT_APPEND_ONLY/);
  const migration=readFileSync(new URL("../migrations/0012_payment_audit_append_only.sql",import.meta.url),"utf8");
  assert.match(migration,/BEFORE UPDATE ON payment_audit/);
  assert.match(migration,/BEFORE DELETE ON payment_audit/);
  assert.match(migration,/PAYMENT_AUDIT_APPEND_ONLY/);
});

test("runtime payout DDL enforces positive integer amounts and supported request scope",()=>{
  const runtime=bodyOf("ensurePaymentSchema","function moneyCents");
  assert.match(runtime,/trg_payout_request_validate_insert/);
  assert.match(runtime,/PAYOUT_AMOUNT_MUST_BE_POSITIVE_INTEGER/);
  assert.match(runtime,/PAYOUT_CURRENCY_UNSUPPORTED/);
  assert.match(runtime,/PAYOUT_MODE_INVALID/);
  assert.match(runtime,/PAYOUT_IDENTITY_INVALID/);
});

test("runtime payout schema freezes request rows until an atomic lifecycle exists",()=>{
  const runtime=bodyOf("ensurePaymentSchema","function moneyCents");
  assert.match(runtime,/trg_payout_request_no_update/);
  assert.match(runtime,/trg_payout_request_no_delete/);
  assert.match(runtime,/PAYOUT_REQUEST_IMMUTABLE/);
  const migration=readFileSync(new URL("../migrations/0009_payout_request_immutable_lifecycle.sql",import.meta.url),"utf8");
  assert.match(migration,/BEFORE UPDATE ON payout_requests/);
  assert.match(migration,/BEFORE DELETE ON payout_requests/);
  assert.match(migration,/PAYOUT_REQUEST_IMMUTABLE/);
});

test("runtime schema has a fail-closed trigger for dispute hold and audit",()=>{
  assert.match(source,/trg_payment_dispute_validate_insert/);
  assert.match(source,/PAYMENT_DISPUTE_TRANSACTION_SCOPE_INVALID/);
  assert.match(source,/PAYMENT_DISPUTE_ALREADY_OPEN/);
  assert.match(source,/changes\(\)<>1/);
  assert.match(source,/trg_payment_dispute_atomic_hold_audit/);
  assert.match(source,/PAYMENT_DISPUTE_HOLD_ATOMIC_FAILED/);
  assert.match(source,/PAYMENT_DISPUTE_AUDIT_ATOMIC_FAILED/);
  assert.match(source,/PAYMENT_DISPUTE_ACTOR_REQUIRED/);
  assert.match(source,/NEW\.opened_by_user_id/);
  assert.match(source,/user_id=NEW\.opened_by_user_id AND result='OK'/);
});


test("runtime transaction schema permits only dispute-bound paid-to-held transition",()=>{
  const runtime=bodyOf("ensurePaymentSchema","function moneyCents");
  assert.match(runtime,/trg_payment_transaction_guard_update/);
  assert.match(runtime,/trg_payment_transaction_no_delete/);
  assert.match(runtime,/PAYMENT_TRANSACTION_IMMUTABLE/);
  assert.match(runtime,/OLD\.status='paid' AND NEW\.status='held'/);
  assert.match(runtime,/d\.transaction_id=OLD\.id AND d\.status='open'/);
  const migration=readFileSync(new URL("../migrations/0011_payment_transaction_immutable_guard.sql",import.meta.url),"utf8");
  assert.match(migration,/BEFORE UPDATE ON payment_transactions/);
  assert.match(migration,/BEFORE DELETE ON payment_transactions/);
  assert.match(migration,/PAYMENT_TRANSACTION_IMMUTABLE/);
});

test("runtime dispute schema freezes dispute rows until atomic resolution exists",()=>{
  const runtime=bodyOf("ensurePaymentSchema","function moneyCents");
  assert.match(runtime,/trg_payment_dispute_no_update/);
  assert.match(runtime,/trg_payment_dispute_no_delete/);
  assert.match(runtime,/PAYMENT_DISPUTE_IMMUTABLE/);
  const migration=readFileSync(new URL("../migrations/0010_payment_dispute_immutable_until_atomic_resolution.sql",import.meta.url),"utf8");
  assert.match(migration,/BEFORE UPDATE ON payment_disputes/);
  assert.match(migration,/BEFORE DELETE ON payment_disputes/);
  assert.match(migration,/PAYMENT_DISPUTE_IMMUTABLE/);
});

test("dispute actor column is introduced by the additive migration before trigger use",()=>{
  const migration=readFileSync(new URL("../migrations/0006_payment_dispute_atomicity.sql",import.meta.url),"utf8");
  assert.match(migration,/ALTER TABLE payment_disputes ADD COLUMN opened_by_user_id TEXT/);
  assert.match(migration,/trg_payment_dispute_atomic_hold_audit/);
});


test("payment onboarding creates account, wallet and audit in one checked D1 batch",()=>{
  const body=bodyOf("paymentOnboard","async function paymentStatus");
  assert.match(body,/env\.DB\.batch\(\[/);
  assert.match(body,/INSERT INTO payment_accounts/);
  assert.match(body,/INSERT INTO wallets/);
  assert.match(body,/INSERT INTO payment_audit/);
  assert.match(body,/onboardingResults\.length!==3/);
  assert.match(body,/onboardingResults\.some\(result=>Number\(result\?\.meta\?\.changes\)!==1\)/);
  assert.match(body,/PAYMENT_ONBOARDING_ATOMIC_CREATE_FAILED/);
  assert.doesNotMatch(body,/await paymentAudit\(/);
});
