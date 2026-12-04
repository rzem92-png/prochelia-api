import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("webhook request bodies are bounded before parsing, signature checks and database access", () => {
  const start = source.indexOf("async function readWebhookBodyLimited(request) {");
  const end = source.indexOf("\nasync function openPaymentDispute", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const body = source.slice(start, end);
  assert.match(body, /MAX_WEBHOOK_BODY_BYTES = 256 \* 1024/);
  assert.match(body, /content-length/);
  assert.ok(body.includes(String.raw`if (!/^\\d+$/.test(declared))`), "Content-Length must be parsed as decimal digits");
  assert.match(body, /part\.value\.byteLength/);
  assert.match(body, /await reader\.cancel\(\)/);
  assert.ok(body.indexOf("readWebhookBodyLimited(request)") < body.indexOf("verifyWebhookSignature(request, env, raw)"));
  assert.match(body, /WEBHOOK_BODY_TOO_LARGE/);
  assert.match(body, /INVALID_WEBHOOK_BODY/);
});

test("oversized webhook bodies fail before any schema initialization or event persistence", () => {
  const start = source.indexOf("async function paymentWebhook(request, env) {");
  const end = source.indexOf("\nasync function openPaymentDispute", start);
  const body = source.slice(start, end);
  assert.ok(body.indexOf("readWebhookBodyLimited(request)") < body.indexOf("verifyWebhookSignature(request, env, raw)"));
  assert.ok(body.indexOf("body.tooLarge?413:400") < body.indexOf("await ensurePaymentSchema(env)"));
  assert.ok(body.indexOf("readWebhookBodyLimited(request)") < body.indexOf("JSON.parse(raw)"));
});
