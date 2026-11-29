import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const config = JSON.parse(await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
const observability = config.observability;

test("Production Worker redacts query strings and disables automatic request invocation logs", () => {
  assert.equal(observability.enabled, true);
  assert.equal(observability.head_sampling_rate, 1);
  assert.equal(observability.redact_query_string, true);
  assert.equal(observability.logs.enabled, true);
  assert.equal(observability.logs.invocation_logs, false);
  assert.equal(observability.logs.head_sampling_rate, 1);
  assert.equal(observability.logs.persist, true);
  assert.equal(observability.traces.enabled, false);
  assert.equal(observability.traces.persist, false);
});

test("Custom Worker logs do not contain request URLs, identity or credentials", async () => {
  const sources = await Promise.all(["index.js", "v7.js", "v7-routes.js"].map(
    name => readFile(new URL("../src/" + name, import.meta.url), "utf8")
  ));
  const logLines = sources.flatMap(source => source.split("\n").filter(line => /console\.(log|info|warn|debug|error)\s*\(/.test(line)));
  for (const line of logLines) {
    assert.doesNotMatch(line, /request\.url|authorization|token|secret|email|user_id|client_id|payload|body/i, line);
  }
});
