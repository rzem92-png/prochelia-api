import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sql = await readFile(new URL("../scripts/tenant-backfill-audit.sql", import.meta.url), "utf8");
const executable = sql.replace(/^\\s*--.*$/gm, "");

test("tenant backfill candidate audit is read-only", () => {
  for (const keyword of ["INSERT", "UPDATE", "DELETE", "REPLACE", "ALTER", "DROP", "CREATE", "ATTACH", "DETACH"]) {
    assert.doesNotMatch(executable, new RegExp("\\b" + keyword + "\\b", "i"));
  }
  assert.match(executable, /UNIQUE_CANDIDATE_REQUIRES_REVIEW/);
  assert.match(executable, /AMBIGUOUS_MULTIPLE_ORGANIZATIONS/);
  assert.match(executable, /PARTY_TENANT_MISMATCH/);
  assert.match(executable, /candidate_tenant_id/);
});
