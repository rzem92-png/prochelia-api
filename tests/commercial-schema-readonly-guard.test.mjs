import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { commercialRecruitmentSchemaReady } from "../src/index.js";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("commercial and recruitment schema readiness is read-only and matches migration 0008", () => {
  const start = source.indexOf("export async function commercialRecruitmentSchemaReady(env) {");
  const end = source.indexOf("\nfunction ", start + 10);
  const helper = source.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(helper, /sqlite_master/);
  for (const name of ["commercial_prospects","commercial_playbooks","recruitment_candidates","copilot_growth_actions","sales_results","idx_commercial_prospects_priority","idx_recruitment_candidates"]) {
    assert.ok(helper.includes(name), `missing migration object ${name}`);
  }
  assert.equal(/CREATE\s+(TABLE|INDEX)/i.test(helper), false);
  assert.match(source, /COMMERCIAL_RECRUITMENT_SCHEMA_MIGRATION_REQUIRED/);
  assert.equal(source.includes("ensureCommercialRecruitmentSchema"), false);
});

function schemaDb(rows, fail = false) {
  const calls = [];
  return { calls, prepare(sql) { return { async all() {
    calls.push(sql);
    if (fail) throw new Error("sqlite_master unavailable");
    return { results: rows };
  }}; }};
}
const required = [
  ["table","commercial_prospects"],["table","commercial_playbooks"],
  ["table","recruitment_candidates"],["table","copilot_growth_actions"],
  ["table","sales_results"],["index","idx_commercial_prospects_priority"],
  ["index","idx_recruitment_candidates"]
].map(([type,name]) => ({type,name}));

test("commercial and recruitment readiness requires every migration object", async () => {
  const DB = schemaDb(required);
  assert.equal(await commercialRecruitmentSchemaReady({DB}), true);
  assert.equal(DB.calls.length, 1);
  assert.match(DB.calls[0], /sqlite_master/);
});
test("commercial and recruitment readiness fails closed when D1 or a migration object is missing", async () => {
  assert.equal(await commercialRecruitmentSchemaReady({DB:schemaDb(required.slice(0,-1))}), false);
  assert.equal(await commercialRecruitmentSchemaReady({}), false);
  assert.equal(await commercialRecruitmentSchemaReady({DB:schemaDb([],true)}), false);
});
