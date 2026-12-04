import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readWebhookBodyLimited } from "../src/index.js";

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

test("bounded reader accepts a valid small UTF-8 payload", async () => {
  const request = new Request("https://example.test/webhook", { method:"POST", body:"{\\"ok\\":true}" });
  const result = await readWebhookBodyLimited(request);
  assert.deepEqual(result, {ok:true,raw:"{\\"ok\\":true}"});
});

test("bounded reader rejects a declared oversized body without consuming it", async () => {
  const request = new Request("https://example.test/webhook", {
    method:"POST", headers:{"content-length":String(256 * 1024 + 1)}
  });
  const result = await readWebhookBodyLimited(request);
  assert.deepEqual(result, {ok:false,tooLarge:true});
});

test("bounded reader cancels a streaming body as soon as the byte limit is crossed", async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(256 * 1024));
      controller.enqueue(new Uint8Array([1]));
    },
    cancel() { cancelled = true; }
  });
  const request = new Request("https://example.test/webhook", {method:"POST",body:stream,duplex:"half"});
  const result = await readWebhookBodyLimited(request);
  assert.deepEqual(result, {ok:false,tooLarge:true});
  assert.equal(cancelled, true);
});

test("bounded reader rejects malformed UTF-8", async () => {
  const request = new Request("https://example.test/webhook", {
    method:"POST", body:new Uint8Array([0xff,0xfe])
  });
  const result = await readWebhookBodyLimited(request);
  assert.deepEqual(result, {ok:false,tooLarge:false});
});
