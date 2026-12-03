import test from "node:test";
import assert from "node:assert/strict";
import { handleV7Route } from "../src/v7-routes.js";

test("V7 route failures return a generic error without leaking exception messages", async () => {
  const request = new Request("https://example.test/api/v7/check/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{"
  });

  const response = await handleV7Route(request, {}, "/api/v7/check/email", null);
  const payload = await response.json();

  assert.equal(response.status, 500);
  assert.equal(payload.ok, false);
  assert.equal(payload.error, "INTERNAL_ERROR");
  assert.equal(Object.hasOwn(payload, "stack"), false);
  assert.equal(JSON.stringify(payload).includes("Unexpected end"), false);
});
