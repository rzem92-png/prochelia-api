import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import worker from "../src/index.js";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("API surface and source comments use current BELYBUZ brand", () => {
  assert.doesNotMatch(source, /PROCHÉLIA/);
  assert.match(source, /BELYBUZ API/);
  assert.match(source, /BELYBUZ/);
  assert.match(source, /filename="belybuz-finance-/);
  assert.match(source, /filename="belybuz-finance-.*csv/);
  assert.doesNotMatch(source, /filename="prochelia-finance-/);
});

test("historical technical event identifiers remain unchanged", () => {
  assert.match(source, /PROCHELIA_SECURITY_CODES/);
});

test("public API info does not advertise unimplemented payment routes", async () => {
  const response = await worker.fetch(new Request("https://example.test/api/info"), {});
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.writes.payments, false);
  assert.deepEqual(payload.payment_capability, { status: "NOT_IMPLEMENTED", write_enabled: false });
  assert.ok(!payload.routes.some(route => route.startsWith("/api/payments/")));
});
