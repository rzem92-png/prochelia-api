import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { strategicSchemaReady } from "../src/strategic-schema-readiness.js";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("strategic dispatcher uses read-only migration readiness and no runtime DDL", () => {
  assert.match(source, /import \{ strategicSchemaReady \} from "\.\/strategic-schema-readiness\.js"/);
  assert.match(source, /STRATEGIC_SCHEMA_MIGRATION_REQUIRED/);
  const helper = source.slice(source.indexOf("async function ensureStrategicSchema"), source.indexOf("function promotionCandidate"));
  assert.doesNotMatch(helper, /CREATE TABLE|CREATE INDEX|ALTER TABLE|\.run\(/);
  assert.match(helper, /strategicSchemaReady/);
});

function dbMock(missing = null, shouldThrow = false) {
  let calls = 0;
  return {
    get calls() { return calls; },
    prepare() {
      return { async all() {
        calls++;
        if (shouldThrow) throw new Error("D1 unavailable");
        const names = [
          "promotions","promotion_recommendations","commercial_events","market_signals","client_value_scores","strategic_alerts",
          "idx_promotions_active","idx_promotion_reco_status","idx_commercial_events","idx_market_signals"
        ];
        return { results: names.filter(name => name !== missing).map(name => ({
          type: name.startsWith("idx_") ? "index" : "table", name
        })) };
      }};
    }
  };
}

test("strategic readiness accepts all migration 0010 objects", async () => {
  const db = dbMock();
  assert.equal(await strategicSchemaReady(db), true);
  assert.equal(db.calls, 1);
});

test("strategic readiness fails closed for missing objects or unavailable D1", async () => {
  assert.equal(await strategicSchemaReady(dbMock("promotions")), false);
  assert.equal(await strategicSchemaReady(dbMock("idx_market_signals")), false);
  assert.equal(await strategicSchemaReady(dbMock(null, true)), false);
  assert.equal(await strategicSchemaReady(null), false);
});
