import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const routerPaths = ["../src/index.js", "../src/v7.js", "../src/v7-routes.js"];
const routers = await Promise.all(routerPaths.map(path => readFile(new URL(path, import.meta.url), "utf8")));
const wrangler = await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8");

test("legacy PROCHÉLIA routers do not load BELYBUZ modules before an explicit cutover", () => {
  for (const [index, source] of routers.entries()) {
    assert.doesNotMatch(
      source,
      /(?:from\s*|import\s*\(\s*|require\s*\(\s*)["'][^"']*(?:\/|\.)belybuz(?:\/|\.)/i,
      `legacy router ${routerPaths[index]} must not mount BELYBUZ modules implicitly`
    );
  }
});

test("legacy Worker configuration preserves existing PROCHÉLIA resources during staged BELYBUZ evolution", () => {
  const config = JSON.parse(wrangler);
  assert.equal(config.name, "prochelia-api");
  assert.match(config.d1_databases[0].database_id, /^[0-9a-f-]{36}$/i);
  assert.doesNotMatch(wrangler, /belybuz/i);
});

test("BELYBUZ capabilities remain modular within the PROCHÉLIA product lineage", async () => {
  const source = await readFile(new URL("../src/belybuz/orbit/canonical-json-preflight.js", import.meta.url), "utf8");
  assert.ok(source.length > 0);
  assert.doesNotMatch(source, /from\s*["'][^"']*(?:prochelia|tenant-resource-authorization|accounting-api)[^"']*["']/i);
});

test("BELYBUZ continuity records live infrastructure blockers without enabling operations", async () => {
  const continuity = await readFile(new URL("../docs/architecture/BELYBUZ-PROCHELIA-CONTINUITY.md", import.meta.url), "utf8");
  const adr = await readFile(new URL("../docs/architecture/ADR-BELYBUZ-DEDICATED-PLATFORM-BOUNDARY.md", import.meta.url), "utf8");
  assert.match(continuity, /BELYBUZ is the new identity and continued evolution of PROCHÉLIA/i);
  assert.match(continuity, /Do not create a parallel BELYBUZ stack/i);
  assert.match(continuity, /prochelia-preview-backups-eu-v2/);
  assert.match(continuity, /jurisdiction remains unverified/i);
  assert.match(continuity, /query-string redaction disabled/i);
  assert.match(continuity, /invocation logs enabled/i);
  assert.match(continuity, /real-time issues enabled/i);
  assert.match(continuity, /37 tables but no `d1_migrations` registry table/i);
  assert.match(continuity, /95 tables and 23 migration records/i);
  assert.match(continuity, /109 tables and 33 migration records/i);
  assert.match(continuity, /37 application tables in production, 94 in the EU preview database and 108 in the legacy preview database/i);
  assert.match(continuity, /missing 57 table names present in EU preview/i);
  assert.match(continuity, /exactly 23 entries, `0000`–`0022`/i);
  assert.match(continuity, /remaining 14 canonical migrations/i);
  assert.match(continuity, /Production has no migration registry/i);
  assert.match(continuity, /explicitly performs no backfill or tenant assignment/i);
  assert.match(continuity, /payment audit tables without a `tenant_id` column/i);
  assert.match(continuity, /does not itself reconcile the existing legacy `accounting_ledger` table/i);
  assert.match(continuity, /migration `0036` is not cleared for application/i);
  assert.match(continuity, /all four workflows completed successfully on that exact SHA/i);
  assert.match(continuity, /Cloudflare with `SQLITE_AUTH`/i);
  assert.match(continuity, /main.protected=false/i);
  assert.match(continuity, /corrected exact-head run is green/i);
  assert.match(continuity, /production remains NO-GO/i);
  assert.match(adr, /one product lineage, not a second platform/i);
  assert.match(adr, /Do not create a parallel BELYBUZ production Worker/i);
  assert.match(adr, /NO-GO/i);
});
