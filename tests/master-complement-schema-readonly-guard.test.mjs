import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { masterComplementSchemaReady } from '../src/master-complement-schema-readiness.js';

const REQUIRED_OBJECTS = [
  'table:brand_identity', 'table:brand_assets', 'table:brand_clearance_log',
  'table:interface_profiles', 'table:support_cases', 'table:support_case_events',
  'table:copilot_resolution_rules', 'index:idx_support_cases_status',
  'index:idx_support_case_events_case', 'index:idx_brand_assets_type',
  'index:idx_clearance_term'
];
const REQUIRED_ROLES = ['CLIENT', 'SOCIETE', 'INTERVENANT', 'GERANTE'];
const REQUIRED_SCENARIOS = [
  'DELAY_LIGHT', 'NOTIFICATION_FAILED', 'DOCUMENT_REMINDER',
  'SIMPLE_REFUND_CHECK', 'DUPLICATE_PAYMENT', 'IDENTITY_SECURITY',
  'DATA_INCIDENT', 'LEGAL_DISPUTE', 'INTERVENANT_ABSENT', 'CLIENT_COMPLAINT'
];

function mock({ missing = [], brand = true, roles = true, scenarios = true, throws = false } = {}) {
  const objects = REQUIRED_OBJECTS.filter(item => !missing.includes(item));
  return {
    prepare(sql) {
      return {
        bind() { return this; },
        async all() {
          if (throws) throw new Error('D1 unavailable');
          if (sql.includes('sqlite_master')) {
            return { results: objects.map(item => {
              const [type, name] = item.split(':');
              return { type, name };
            }) };
          }
          if (sql.includes('SELECT role')) {
            return { results: roles ? REQUIRED_ROLES.map(role => ({ role })) : [] };
          }
          if (sql.includes('SELECT scenario_key')) {
            return { results: scenarios ? REQUIRED_SCENARIOS.map(scenario_key => ({ scenario_key })) : [] };
          }
          return { results: [] };
        },
        async first() {
          if (throws) throw new Error('D1 unavailable');
          return { ok: brand ? 1 : 0 };
        }
      };
    }
  };
}

test('readiness requires every schema object and every initial record', async () => {
  assert.equal(await masterComplementSchemaReady(mock()), true);
  assert.equal(await masterComplementSchemaReady(null), false);
  assert.equal(await masterComplementSchemaReady(mock({ missing: ['table:support_cases'] })), false);
  assert.equal(await masterComplementSchemaReady(mock({ brand: false })), false);
  assert.equal(await masterComplementSchemaReady(mock({ roles: false })), false);
  assert.equal(await masterComplementSchemaReady(mock({ scenarios: false })), false);
  assert.equal(await masterComplementSchemaReady(mock({ throws: true })), false);
});

test('seed migration is additive and complete', async () => {
  const migration = await readFile(new URL('../migrations-preview-canonical/0025_master_complement_initial_seed.sql', import.meta.url), 'utf8');
  assert.match(migration, /INSERT OR IGNORE INTO brand_identity/);
  for (const value of [...REQUIRED_ROLES, ...REQUIRED_SCENARIOS]) assert.ok(migration.includes(value));
  assert.doesNotMatch(migration, /\\b(DROP|DELETE|UPDATE)\\s+/i);
});

test('runtime helper contains no DDL or seed writes', async () => {
  const source = await readFile(new URL('../src/index.js', import.meta.url), 'utf8');
  const start = source.indexOf('async function ensureProcheliaMasterComplementSchema');
  const end = source.indexOf('\\nfunction supportRoleAllowed', start);
  assert.ok(start >= 0 && end > start);
  const helper = source.slice(start, end);
  assert.doesNotMatch(helper, /CREATE TABLE|CREATE INDEX|INSERT OR IGNORE/i);
  assert.match(helper, /masterComplementSchemaReady/);
});
