import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, webcrypto } from "node:crypto";
import { signSecurityCodeWebhook } from "../src/index.js";

globalThis.crypto ??= webcrypto;

const secret = "test-only-secret-with-at-least-32-characters";
const body = JSON.stringify({ event: "PROCHELIA_SECURITY_CODES", mission_id: "mission-test" });
const timestamp = 1796371200;
const eventId = "6a5a1a1e-2c2d-4c3b-8a9d-4f5a6b7c8d9e";

test("mission security webhook uses standard HMAC-SHA-256 over timestamp, event id and exact body", async () => {
  const canonical = `${timestamp}.${eventId}.${body}`;
  const expected = createHmac("sha256", secret).update(canonical, "utf8").digest("hex");
  assert.equal(await signSecurityCodeWebhook(secret, body, timestamp, eventId), expected);
});

test("signature changes when timestamp, event id or payload changes", async () => {
  const baseline = await signSecurityCodeWebhook(secret, body, timestamp, eventId);
  assert.notEqual(await signSecurityCodeWebhook(secret, body, timestamp + 1, eventId), baseline);
  assert.notEqual(await signSecurityCodeWebhook(secret, body, timestamp, "7b6b2b2f-3d3e-5d4c-9b0e-5a6b7c8d9e0f"), baseline);
  assert.notEqual(await signSecurityCodeWebhook(secret, body + " ", timestamp, eventId), baseline);
});

test("signer rejects weak or malformed signing inputs", async () => {
  await assert.rejects(() => signSecurityCodeWebhook("short", body, timestamp, eventId), /INVALID_SECURITY_WEBHOOK_SIGNING_INPUT/);
  await assert.rejects(() => signSecurityCodeWebhook(secret, body, 1.5, eventId), /INVALID_SECURITY_WEBHOOK_SIGNING_INPUT/);
  await assert.rejects(() => signSecurityCodeWebhook(secret, body, timestamp, "not-an-event-id"), /INVALID_SECURITY_WEBHOOK_SIGNING_INPUT/);
});

test("sender requires HTTPS, disables redirects, and does not use the legacy secret-prefix digest", async () => {
  const source = (await import("node:fs/promises")).readFile
    ? await (await import("node:fs/promises")).readFile(new URL("../src/index.js", import.meta.url), "utf8")
    : "";
  const start = source.indexOf("async function deliverSecurityCodes(env, payload) {");
  const end = source.indexOf("\n}\n", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const implementation = source.slice(start, end);
  assert.match(implementation, /target\.protocol !== 'https:'/);
  assert.match(implementation, /redirect:'error'/);
  assert.match(implementation, /x-prochelia-timestamp/);
  assert.match(implementation, /x-prochelia-event-id/);
  assert.match(implementation, /idempotency-key/);
  assert.doesNotMatch(implementation, /sha256Base64url\(secret \+ '\.' \+ body\)/);
});


test("security-code webhook sender requires an exact DNS hostname allowlist", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const start = source.indexOf("async function deliverSecurityCodes(env, payload) {");
  const end = source.indexOf("\n}\n", start);
  const implementation = source.slice(start, end);
  assert.match(implementation, /SECURITY_CODE_WEBHOOK_HOSTS/);
  assert.match(implementation, /allowlist\.includes\(hostname\)/);
  assert.match(implementation, /validDnsName/);
  assert.match(implementation, /ipLiteral/);
  assert.match(implementation, /forbiddenLocal/);
  assert.match(implementation, /redirect:'error'/);
});

test("webhook allowlist is exact and does not permit wildcard or suffix matching", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const start = source.indexOf("async function deliverSecurityCodes(env, payload) {");
  const end = source.indexOf("\n}\n", start);
  const implementation = source.slice(start, end);
  assert.match(implementation, /!allowlist\.includes\(hostname\)/);
  assert.doesNotMatch(implementation, /hostname\.endsWith\([^)]*allowlist|allowlist\.some\([^)]*endsWith/);
});
