import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { operationalSchemaReady } from "../src/operational-schema-readiness.js";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("operational request paths gate on read-only migration readiness", () => {
  assert.match(source, /import \{ operationalSchemaReady \} from "\.\/operational-schema-readiness\.js"/);
  assert.match(source, /OPERATIONAL_SCHEMA_MIGRATION_REQUIRED/);
  const helper = source.slice(source.indexOf("async function ensureOperationalSchema"), source.indexOf("async function tableExists"));
  assert.doesNotMatch(helper, /CREATE TABLE|CREATE INDEX|ALTER TABLE|\.run\(/);
  assert.match(helper, /operationalSchemaReady/);
});

function dbMock(missing = null, shouldThrow = false) {
  let calls = 0;
  return {
    get calls() { return calls; },
    prepare(sql) {
      return { async all() {
        calls++;
        if (shouldThrow) throw new Error("D1 unavailable");
        const names = [
          "action_outbox","copilot_briefings","loyalty_events","loyalty_balances",
          "quality_events","b2b_leads","capacity_snapshots","finance_forecasts","system_checks",
          "idx_action_outbox_status","idx_copilot_briefings_open","idx_capacity_date"
        ];
        return { results: names.filter(name => name !== missing).map(name => ({
          type: name.startsWith("idx_") ? "index" : "table", name
        })) };
      }};
    }
  };
}

test("operational readiness accepts the complete migration 0014 schema", async () => {
  const db = dbMock();
  assert.equal(await operationalSchemaReady(db), true);
  assert.equal(db.calls, 1);
});

test("operational readiness fails closed for missing objects or unavailable D1", async () => {
  assert.equal(await operationalSchemaReady(dbMock("action_outbox")), false);
  assert.equal(await operationalSchemaReady(dbMock("idx_capacity_date")), false);
  assert.equal(await operationalSchemaReady(dbMock(null, true)), false);
  assert.equal(await operationalSchemaReady(null), false);
});
