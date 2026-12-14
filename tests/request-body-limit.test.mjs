import test from "node:test";
import assert from "node:assert/strict";
import { readJsonBodyLimited } from "../src/request-body.js";

const makeRequest = (body, headers = {}) => new Request("https://example.test/api/demo", {
  method: "POST",
  headers: { "content-type": "application/json", ...headers },
  body
});

test("bounded JSON reader accepts valid UTF-8 JSON within the byte limit", async () => {
  const result = await readJsonBodyLimited(makeRequest('{"ok":true}'), 64);
  assert.equal(result.ok, true);
  assert.deepEqual(result.value, { ok: true });
});

test("bounded JSON reader rejects an oversized streamed body without Content-Length", async () => {
  const result = await readJsonBodyLimited(makeRequest("x".repeat(8193)), 8192);
  assert.deepEqual(result, { ok: false, status: 413, error: "BODY_TOO_LARGE" });
});

test("bounded JSON reader rejects an oversized body even when Content-Length understates it", async () => {
  const result = await readJsonBodyLimited(makeRequest("x".repeat(8193), { "content-length": "1" }), 8192);
  assert.deepEqual(result, { ok: false, status: 413, error: "BODY_TOO_LARGE" });
});

test("bounded JSON reader rejects a declared oversized body before parsing", async () => {
  const result = await readJsonBodyLimited(makeRequest("{}", { "content-length": "9000" }), 8192);
  assert.deepEqual(result, { ok: false, status: 413, error: "BODY_TOO_LARGE" });
});

test("bounded JSON reader rejects malformed Content-Length", async () => {
  const result = await readJsonBodyLimited(makeRequest("{}", { "content-length": "-1" }), 8192);
  assert.deepEqual(result, { ok: false, status: 400, error: "INVALID_CONTENT_LENGTH" });
});

test("bounded JSON reader rejects malformed JSON and invalid UTF-8", async () => {
  const malformed = await readJsonBodyLimited(makeRequest("{"), 64);
  assert.deepEqual(malformed, { ok: false, status: 400, error: "INVALID_JSON" });
  const invalidUtf8 = await readJsonBodyLimited(makeRequest(new Uint8Array([0xff, 0xfe])), 64);
  assert.deepEqual(invalidUtf8, { ok: false, status: 400, error: "INVALID_JSON" });
});
