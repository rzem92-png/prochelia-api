import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflows = [
  ".github/workflows/deploy-supra-preview-manual.yml",
  ".github/workflows/preview-directory-e2e-acceptance.yml"
];

for (const path of workflows) {
  test(`${path} is an unconditional hard stop without remote credentials or commands`, async () => {
    const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8");
    assert.match(source, /HARD STOP/);
    assert.match(source, /workflow_dispatch:/);
    assert.match(source, /exit 1/);
    assert.doesNotMatch(source, /workflow_run:|secrets\.|wrangler|curl\s|d1 execute|aws s3|fetch\(/i);
    assert.doesNotMatch(source, /^\s*if:\s/m);
  });
}
