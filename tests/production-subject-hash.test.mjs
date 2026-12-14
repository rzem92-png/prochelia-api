import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("production rate-limit identity trusts only the Cloudflare edge client-IP header", () => {
  const start = source.indexOf("async function productionSubjectHash(request, route)");
  const end = source.indexOf("\nexport async function productionRateLimit", start);
  assert.ok(start >= 0 && end > start, "productionSubjectHash must remain present");
  const implementation = source.slice(start, end);
  assert.match(implementation, /CF-Connecting-IP/);
  assert.match(implementation, /\|\|\s*'unknown'/);
  assert.match(implementation, /sha256Base64url/);
  assert.doesNotMatch(implementation, /X-Forwarded-For/i);
});
