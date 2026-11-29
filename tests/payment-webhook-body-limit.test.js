import test from "node:test";
import assert from "node:assert/strict";
import { readBoundedWebhookBody, readBoundedRequestBody, readBoundedJson, isJsonMediaType } from "../src/index.js";
import worker from "../src/index.js";

const url = "https://example.test/api/payments/webhook";
const streamRequest = (chunks, headers = {}) => new Request(url, {
  method: "POST",
  headers,
  body: new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    }
  }),
  duplex: "half"
});
const bytes = (text) => new TextEncoder().encode(text);

test("rejects declared webhook payloads above the cap before reading", async () => {
  const request = streamRequest([bytes("tiny")], { "content-length": "100" });
  assert.deepEqual(await readBoundedWebhookBody(request, 10), {
    ok: false, status: 413, error: "WEBHOOK_BODY_TOO_LARGE"
  });
});

test("rejects streamed webhook payloads above the cap without Content-Length", async () => {
  const request = streamRequest([bytes("1234"), bytes("567")]);
  assert.deepEqual(await readBoundedWebhookBody(request, 6), {
    ok: false, status: 413, error: "WEBHOOK_BODY_TOO_LARGE"
  });
});

test("accepts a body exactly at the configured byte cap", async () => {
  const request = streamRequest([bytes("he"), bytes("llo")], { "content-length": "5" });
  assert.deepEqual(await readBoundedWebhookBody(request, 5), {
    ok: true, body: "hello", byteLength: 5
  });
});

test("rejects malformed Content-Length values", async () => {
  for (const value of ["-1", "1.5", "1e2", "abc"]) {
    const request = streamRequest([bytes("x")], { "content-length": value });
    assert.equal((await readBoundedWebhookBody(request, 10)).error, "INVALID_WEBHOOK_CONTENT_LENGTH");
  }
});

test("rejects mismatched Content-Length", async () => {
  const request = streamRequest([bytes("hello")], { "content-length": "4" });
  assert.equal((await readBoundedWebhookBody(request, 10)).error, "WEBHOOK_CONTENT_LENGTH_MISMATCH");
});

test("rejects invalid UTF-8", async () => {
  const request = streamRequest([new Uint8Array([0xff, 0xfe])]);
  assert.equal((await readBoundedWebhookBody(request, 10)).error, "INVALID_WEBHOOK_UTF8");
});

test("returns a bounded read error for a failing stream", async () => {
  const request = new Request(url, {
    method: "POST",
    body: new ReadableStream({ start(controller) { controller.error(new Error("stream failure")); } }),
    duplex: "half"
  });
  assert.equal((await readBoundedWebhookBody(request, 10)).error, "WEBHOOK_BODY_READ_FAILED");
});

test("rejects invalid byte-cap configuration", async () => {
  const request = streamRequest([bytes("x")]);
  await assert.rejects(readBoundedWebhookBody(request, 0), TypeError);
});

test("unconfigured webhook endpoint fails closed before D1 access", async () => {
  const response = await worker.fetch(new Request(url, { method: "POST", body: "ignored" }), {});
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "PAYMENT_WEBHOOK_NOT_CONFIGURED");
});

test("webhook endpoint rejects methods other than POST", async () => {
  const response = await worker.fetch(new Request(url, { method: "GET" }), {});
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "POST");
});

test("accepts leading zeroes in a valid decimal Content-Length", async () => {
  const request = streamRequest([bytes("x")], { "content-length": "01" });
  assert.deepEqual(await readBoundedWebhookBody(request, 10), {
    ok: true, body: "x", byteLength: 1
  });
});


test("cancels a request body rejected by declared Content-Length", async () => {
  let cancelled = false;
  const request = new Request(url, {
    method: "POST",
    headers: { "content-length": "100" },
    body: new ReadableStream({
      start(controller) { controller.enqueue(bytes("small")); },
      cancel() { cancelled = true; }
    }),
    duplex: "half"
  });
  assert.equal((await readBoundedRequestBody(request, 10)).error, "BODY_TOO_LARGE");
  assert.equal(cancelled, true);
});

test("cancels the stream when a non-byte chunk is received", async () => {
  let cancelled = false;
  const request = new Request(url, {
    method: "POST",
    body: new ReadableStream({
      start(controller) { controller.enqueue({ unexpected: true }); },
      cancel() { cancelled = true; }
    }),
    duplex: "half"
  });
  assert.equal((await readBoundedRequestBody(request, 10)).error, "BODY_READ_FAILED");
  assert.equal(cancelled, true);
});

test("cancels oversized open streams as soon as the cap is exceeded", async () => {
  let cancelled = false;
  const request = new Request(url, {
    method: "POST",
    body: new ReadableStream({
      start(controller) { controller.enqueue(bytes("1234")); controller.enqueue(bytes("5678")); },
      cancel() { cancelled = true; }
    }),
    duplex: "half"
  });
  assert.equal((await readBoundedRequestBody(request, 5)).error, "BODY_TOO_LARGE");
  assert.equal(cancelled, true);
});

test("generic request-body reader accepts exact byte limit", async () => {
  const request = streamRequest([bytes("ab"), bytes("cd")], { "content-length": "04" });
  const result = await readBoundedRequestBody(request, 4);
  assert.equal(result.ok, true);
  assert.equal(result.byteLength, 4);
  assert.deepEqual([...result.bytes], [...bytes("abcd")]);
});

test("generic request-body reader rejects oversized stream", async () => {
  const request = streamRequest([bytes("123"), bytes("456")]);
  assert.equal((await readBoundedRequestBody(request, 5)).error, "BODY_TOO_LARGE");
});

test("generic request-body reader rejects invalid and mismatched lengths", async () => {
  const invalid = streamRequest([bytes("x")], { "content-length": "1.0" });
  assert.equal((await readBoundedRequestBody(invalid, 10)).error, "INVALID_CONTENT_LENGTH");
  const mismatch = streamRequest([bytes("hello")], { "content-length": "4" });
  assert.equal((await readBoundedRequestBody(mismatch, 10)).error, "CONTENT_LENGTH_MISMATCH");
});

test("bounded JSON reader parses valid UTF-8 JSON and rejects malformed input", async () => {
  const valid = streamRequest([bytes('{"safe":true}')]);
  assert.deepEqual(await readBoundedJson(valid, 20), {
    ok: true, body: { safe: true }, byteLength: 13
  });
  const invalid = streamRequest([bytes("{bad")]);
  assert.equal((await readBoundedJson(invalid, 20)).error, "INVALID_JSON");
  const utf8 = streamRequest([new Uint8Array([0xff])]);
  assert.equal((await readBoundedJson(utf8, 20)).error, "INVALID_JSON_UTF8");
});

test("global API body cap rejects oversized mutations before database access", async () => {
  const large = new Uint8Array(256 * 1024 + 1);
  const response = await worker.fetch(new Request("https://api.example.test/api/complaints", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: large
  }), {});
  assert.equal(response.status, 413);
  assert.equal((await response.json()).error, "BODY_TOO_LARGE");
});


test("JSON media type validator accepts JSON and structured JSON types", () => {
  assert.equal(isJsonMediaType("application/json"), true);
  assert.equal(isJsonMediaType("application/json; charset=utf-8"), true);
  assert.equal(isJsonMediaType("application/merge-patch+json"), true);
  assert.equal(isJsonMediaType("application/problem+json"), true);
  assert.equal(isJsonMediaType("text/json"), false);
  assert.equal(isJsonMediaType("text/plain"), false);
  assert.equal(isJsonMediaType(null), false);
});

test("non-JSON mutation is rejected with 415 before D1 readiness checks", async () => {
  const response = await worker.fetch(new Request("https://api.example.test/api/complaints", {
    method: "POST",
    headers: { "content-type": "text/plain" },
    body: "not json"
  }), {});
  assert.equal(response.status, 415);
  assert.equal((await response.json()).error, "UNSUPPORTED_MEDIA_TYPE");
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("JSON mutation media type with parameters passes media gate then fails closed on missing DB", async () => {
  const response = await worker.fetch(new Request("https://api.example.test/api/complaints", {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: "{}"
  }), {});
  assert.equal(response.status, 503);
  assert.notEqual((await response.json()).error, "UNSUPPORTED_MEDIA_TYPE");
});

test("bodyless mutation remains allowed without a Content-Type header", async () => {
  const response = await worker.fetch(new Request("https://api.example.test/api/complaints", { method: "POST" }), {});
  assert.equal(response.status, 503);
  assert.notEqual((await response.json()).error, "UNSUPPORTED_MEDIA_TYPE");
});

test("cancels a body with an unsafe Content-Length integer", async () => {
  let cancelled = false;
  const request = new Request(url, {
    method: "POST",
    headers: { "content-length": "9007199254740992" },
    body: new ReadableStream({
      start(controller) { controller.enqueue(bytes("x")); },
      cancel() { cancelled = true; }
    }),
    duplex: "half"
  });
  const result = await readBoundedRequestBody(request, 10);
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.equal(result.error, "INVALID_CONTENT_LENGTH");
  assert.equal(cancelled, true);
});
