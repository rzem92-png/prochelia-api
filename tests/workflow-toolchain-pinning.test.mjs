import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../.github/workflows/", import.meta.url));
const files = (await readdir(root)).filter(name => /\\.ya?ml$/i.test(name)).sort();
const workflows = await Promise.all(files.map(async name => ({
  name,
  content: await readFile(join(root, name), "utf8")
})));

test("every external GitHub Action reference is pinned to a full commit SHA", () => {
  const violations = [];
  for (const workflow of workflows) {
    for (const [index, line] of workflow.content.split("\n").entries()) {
      const match = line.match(/^\\s*-\\s*uses:\\s*([^\\s#]+)/);
      if (!match) continue;
      const reference = match[1];
      if (reference.startsWith("./")) continue;
      if (!/@[0-9a-f]{40}$/.test(reference)) {
        violations.push(`${workflow.name}:${index + 1}: ${reference}`);
      }
    }
  }
  assert.deepEqual(violations, [], "Unpinned workflow actions detected");
});

test("every Wrangler package invocation uses the exact reviewed version", () => {
  const violations = [];
  let pinnedInvocations = 0;
  for (const workflow of workflows) {
    for (const [index, line] of workflow.content.split("\n").entries()) {
      if (/wrangler@4(?:\\s|$)/.test(line)) {
        violations.push(`${workflow.name}:${index + 1}: floating Wrangler version`);
      }
      if (/wrangler@4\\.171\\.0(?:\\s|$)/.test(line)) pinnedInvocations++;
    }
  }
  assert.deepEqual(violations, [], "Floating Wrangler CLI versions detected");
  assert.ok(pinnedInvocations > 0, "Expected exact Wrangler pins were not found");
});
