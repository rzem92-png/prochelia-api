import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { nationalContinuitySchemaReady } from "../src/national-continuity-schema-readiness.js";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("national continuity routes use read-only migration readiness and no runtime DDL", () => {
  assert.match(source, /import \{ nationalContinuitySchemaReady \} from "\.\/national-continuity-schema-readiness\.js"/);
  assert.match(source, /NATIONAL_CONTINUITY_SCHEMA_MIGRATION_REQUIRED/);
  const helper = source.slice(source.indexOf("async function ensureNationalContinuitySchema"), source.indexOf("function b64"));
  assert.doesNotMatch(helper, /CREATE TABLE|CREATE INDEX|INSERT OR IGNORE|\.run\(/);
  assert.match(helper, /nationalContinuitySchemaReady/);
});

function dbMock(missingObject = null, missingSetting = null, shouldThrow = false) {
  let calls = 0;
  return {
    get calls() { return calls; },
    prepare(sql) {
      return { async all() {
        calls++;
        if (shouldThrow) throw new Error("D1 unavailable");
        if (sql.includes("sqlite_master")) {
          const names = ["platform_scale_config","backup_runs","backup_objects","idx_backup_runs_date","idx_backup_objects_run","idx_scale_key"];
          return { results: names.filter(name => name !== missingObject).map(name => ({
            type: name.startsWith("idx_") ? "index" : "table", name
          })) };
        }
        const keys = ["maxPageSize","defaultPageSize","importBatchSize","noArtificialUserCap","cursorPaginationRecommended","documentsStorage","backupFrequency","backupRetentionDays"];
        return { results: keys.filter(key => key !== missingSetting).map(key => ({key})) };
      }};
    }
  };
}

test("national continuity readiness requires migration 0012 objects and all eight defaults", async () => {
  const db = dbMock();
  assert.equal(await nationalContinuitySchemaReady(db), true);
  assert.equal(db.calls, 2);
});

test("national continuity readiness fails closed on missing object/default or D1 error", async () => {
  assert.equal(await nationalContinuitySchemaReady(dbMock("backup_runs")), false);
  assert.equal(await nationalContinuitySchemaReady(dbMock(null, "backupFrequency")), false);
  assert.equal(await nationalContinuitySchemaReady(dbMock(null, null, true)), false);
  assert.equal(await nationalContinuitySchemaReady(null), false);
});
