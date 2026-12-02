import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const config = JSON.parse(await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8"));

test("Production observability keeps custom errors but disables request invocation logs", () => {
  assert.equal(config.observability.enabled, true);
  assert.equal(config.observability.logs.enabled, true);
  assert.equal(config.observability.logs.invocation_logs, false,
    "invocation logs contain request URLs and must not be persisted by default");
  assert.equal(config.observability.logs.head_sampling_rate, 1,
    "retain custom security/error logs at full sampling");
});

test("Worker Preview database remains pinned to the EU Preview database", () => {
  assert.equal(config.previews.d1_databases[0].database_name, "prochelia-preview-eu-2026-11-17");
  assert.equal(config.previews.d1_databases[0].database_id, "e3cf167c-37e1-4d72-9ac6-b3e27c14b97f");
  assert.notEqual(config.previews.d1_databases[0].database_id, "04f52830-ef5a-4f17-a640-42bbc2381bba");
});


test("Preview config generator cannot re-enable request invocation logs", async () => {
  const generator = await readFile(new URL("../scripts/generate-preview-wrangler-config.mjs", import.meta.url), "utf8");
  assert.match(generator, /observability:\s*\{\s*enabled:\s*true,\s*logs:\s*\{\s*enabled:\s*true,\s*invocation_logs:\s*false,\s*head_sampling_rate:\s*1\s*\}\s*\}/);
});
