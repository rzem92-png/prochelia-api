import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sql = await readFile(new URL("../scripts/tenant-backfill-audit.sql", import.meta.url), "utf8");
const executable = sql.replace(/^\s*--.*$/gm, "");

test("tenant backfill candidate audit is read-only", () => {
  for (const keyword of ["INSERT", "UPDATE", "DELETE", "REPLACE", "ALTER", "DROP", "CREATE", "ATTACH", "DETACH"]) {
    assert.doesNotMatch(executable, new RegExp("\\b" + keyword + "\\b", "i"));
  }
  assert.match(executable, /UNIQUE_CANDIDATE_REQUIRES_REVIEW/);
  assert.match(executable, /AMBIGUOUS_MULTIPLE_ORGANIZATIONS/);
  assert.match(executable, /PARTY_TENANT_MISMATCH/);
  assert.match(executable, /candidate_tenant_id/);
});


test("tenant backfill audit retains orphan availability rows instead of silently dropping them", () => {
  assert.match(sql, /LEFT JOIN intervenants i ON i\.id=a\.intervenant_id/);
  assert.match(sql, /ORPHAN_INTERVENANT_REFERENCE/);
});

test("financial audit marks tenant mismatches and orphan transaction references without proposing a tenant", () => {
  assert.match(sql, /RECONCILIATION_TRANSACTION_TENANT_MISMATCH/);
  assert.match(sql, /TRANSACTION_MISSION_TENANT_MISMATCH/);
  assert.match(sql, /ORPHAN_TRANSACTION_REFERENCE/);
  assert.match(sql, /THEN NULL ELSE COALESCE\(r\.tenant_id,p\.tenant_id\) END/);
});


test("tenant backfill audit matches the canonical lowercase active lifecycle states", () => {
  assert.match(sql, /m\\.status\\s*=\\s*'active'/);
  assert.match(sql, /o\\.status\\s*=\\s*'active'/);
  assert.doesNotMatch(sql, /status\\s*=\\s*'ACTIVE'/);
});
