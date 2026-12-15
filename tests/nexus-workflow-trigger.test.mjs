import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/deploy-nexus-supra-preview.yml", import.meta.url), "utf8");

test("NEXUS Preview validation is triggered by NEXUS-specific code, not generic tenant foundation edits", () => {
  const paths = workflow.split("  workflow_dispatch:")[0];
  assert.match(paths, /- "src\/nexus-entry\.js"/);
  assert.match(paths, /- "src\/belybuz\/nexus-supra-\*\.js"/);
  assert.match(paths, /- "wrangler\.nexus-preview\.jsonc"/);
  assert.match(paths, /- "tests\/nexus-supra-agent\.runtime\.test\.mjs"/);
  assert.doesNotMatch(paths, /- "src\/index\.js"/);
  assert.doesNotMatch(paths, /- "src\/tenant-context\.js"/);
});

test("NEXUS Preview workflow does not self-trigger on its own workflow-file edits", () => {
  const paths = workflow.split("  workflow_dispatch:")[0];
  assert.doesNotMatch(paths, /deploy-nexus-supra-preview\\.yml/);
});
