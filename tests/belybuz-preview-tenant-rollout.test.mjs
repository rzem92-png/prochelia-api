import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/belybuz-preview-tenant-rollout.yml", import.meta.url), "utf8");
const candidateBranch = "belybuz/fix-preview-rollout-pin-20261214";

test("guarded Preview tenant rollout uses one consistent candidate branch gate", () => {
  assert.match(workflow, new RegExp("github\\.ref == 'refs/heads/" + candidateBranch.replaceAll("/", "\\/") + "'"));
  assert.match(workflow, new RegExp('test "\\$GITHUB_REF" = "refs/heads/' + candidateBranch.replaceAll("/", "\\/") + '"'));
  assert.doesNotMatch(workflow, /tenant-nullable-schema-20261213/);
});
