import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

test("outermost Worker response wrapper applies baseline security headers", () => {
  const marker = "const __procheliaResponseSecurityHandle = handle;";
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, "outermost response wrapper must exist");
  const body = source.slice(start);
  assert.match(body, /headers\.set\('X-Content-Type-Options', 'nosniff'\)/);
  assert.match(body, /headers\.set\('X-Frame-Options', 'DENY'\)/);
  assert.match(body, /headers\.set\('Referrer-Policy', 'strict-origin-when-cross-origin'\)/);
  assert.match(body, /headers\.set\('X-Permitted-Cross-Domain-Policies', 'none'\)/);
  assert.match(body, /headers\.set\('Strict-Transport-Security', 'max-age=31536000'\)/);
  assert.match(body, /new Headers\(response\.headers\)/, "existing response headers must be preserved");
  assert.match(body, /status: response\.status/);
});

test("HSTS is conditional on HTTPS and not asserted for HTTP local/test requests", () => {
  const start = source.indexOf("const __procheliaResponseSecurityHandle = handle;");
  const body = source.slice(start);
  assert.match(body, /new URL\(request\.url\)\.protocol === 'https:'/);
});
