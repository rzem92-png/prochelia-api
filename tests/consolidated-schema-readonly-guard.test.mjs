import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { consolidatedSchemaReady, REQUIRED_CONSOLIDATED_TABLES, REQUIRED_PLATFORM_SETTINGS } from "../src/consolidated-schema-readiness.js";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("consolidated routes use read-only migration readiness, never runtime schema DDL", () => {
  assert.match(source, /import \{ consolidatedSchemaReady \} from "\.\/consolidated-schema-readiness\.js"/);
  assert.equal(source.includes("ensureConsolidatedSchema"), false);
  assert.match(source, /CONSOLIDATED_SCHEMA_MIGRATION_REQUIRED/);
});

function dbMock(missingTable = null, missingSetting = null, failAt = null) {
  let calls = 0;
  return {
    get calls() { return calls; },
    prepare(sql) {
      return { bind(value) { return { async first() {
        calls++;
        if (failAt === calls) throw new Error("D1 unavailable");
        if (sql.includes("sqlite_master")) return value === missingTable ? null : {name:value};
        return value === missingSetting ? null : {key:value};
      }}; }};
    }
  };
}

test("consolidated readiness requires every migration table and seeded setting", async () => {
  const db = dbMock();
  assert.equal(await consolidatedSchemaReady(db), true);
  assert.equal(db.calls, REQUIRED_CONSOLIDATED_TABLES.length + REQUIRED_PLATFORM_SETTINGS.length);
});

test("consolidated readiness fails closed for missing tables, settings, or unreadable D1", async () => {
  assert.equal(await consolidatedSchemaReady(dbMock(REQUIRED_CONSOLIDATED_TABLES[0])), false);
  assert.equal(await consolidatedSchemaReady(dbMock(null, REQUIRED_PLATFORM_SETTINGS[0])), false);
  assert.equal(await consolidatedSchemaReady(dbMock(null, null, 2)), false);
  assert.equal(await consolidatedSchemaReady(null), false);
});
