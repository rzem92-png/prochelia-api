import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { paymentSchemaReady } from '../src/payment-schema-readiness.js';

const REQUIRED = [
  'table:payment_accounts', 'table:wallets', 'table:payment_transactions',
  'index:idx_payment_tx_mission', 'index:idx_payment_tx_intervenant',
  'table:payout_requests', 'index:idx_payout_user',
  'table:payment_webhook_events', 'table:payment_disputes',
  'table:payment_reconciliation', 'table:payment_audit',
  'table:payment_wallet_ledger', 'index:idx_wallet_ledger_user_date',
  'index:idx_wallet_ledger_tx',
  'trigger:trg_payment_wallet_ledger_require_wallet',
  'trigger:trg_payment_wallet_ledger_guard_balances',
  'trigger:trg_payment_wallet_ledger_apply',
  'trigger:trg_payment_wallet_ledger_no_update',
  'trigger:trg_payment_wallet_ledger_no_delete'
];

function mock({ missing = [], throws = false } = {}) {
  return {
    prepare() {
      return {
        async all() {
          if (throws) throw new Error('D1 unavailable');
          return {
            results: REQUIRED.filter(item => !missing.includes(item)).map(item => {
              const [type, name] = item.split(':');
              return { type, name };
            })
          };
        }
      };
    }
  };
}

test('payment readiness requires all ledger tables, indexes and immutable-ledger triggers', async () => {
  assert.equal(await paymentSchemaReady(mock()), true);
  assert.equal(await paymentSchemaReady(null), false);
  assert.equal(await paymentSchemaReady(mock({ missing: ['table:payment_transactions'] })), false);
  assert.equal(await paymentSchemaReady(mock({ missing: ['trigger:trg_payment_wallet_ledger_no_delete'] })), false);
  assert.equal(await paymentSchemaReady(mock({ throws: true })), false);
});

test('payment helper is read-only and candidate migration owns DDL', async () => {
  const source = await readFile(new URL('../src/index.js', import.meta.url), 'utf8');
  const start = source.indexOf('async function ensurePaymentSchema');
  const end = source.indexOf('\nfunction moneyCents', start);
  assert.ok(start >= 0 && end > start);
  const helper = source.slice(start, end);
  assert.doesNotMatch(helper, /CREATE TABLE|CREATE INDEX|CREATE TRIGGER/i);
  assert.match(helper, /paymentSchemaReady/);

  const migration = await readFile(new URL('../migrations-preview-canonical/0026_payment_runtime_schema.sql', import.meta.url), 'utf8');
  for (const item of [
    'payment_accounts', 'payment_transactions', 'payment_webhook_events',
    'payment_wallet_ledger', 'trg_payment_wallet_ledger_require_wallet',
    'trg_payment_wallet_ledger_guard_balances', 'trg_payment_wallet_ledger_apply',
    'trg_payment_wallet_ledger_no_update', 'trg_payment_wallet_ledger_no_delete'
  ]) assert.ok(migration.includes(item), `migration must define ${item}`);
});
