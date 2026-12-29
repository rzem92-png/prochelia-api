import test from "node:test";
import assert from "node:assert/strict";
import { inspectForgeObjective } from "../src/forge/objective-integrity.js";

async function hash(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

test("FORGE objective integrity accepts the exact objective digest", async () => {
  const objective = "Auditer la sécurité de l'architecture FORGE.";
  const result = await inspectForgeObjective(objective, await hash(objective));
  assert.equal(result.ok, true);
});

test("FORGE objective integrity rejects a caller-supplied digest mismatch", async () => {
  const result = await inspectForgeObjective("Auditer la sécurité de FORGE.", "a".repeat(64));
  assert.equal(result.ok, false);
  assert.equal(result.reason, "FORGE_OBJECTIVE_HASH_MISMATCH");
});

test("FORGE objective integrity rejects malformed and oversized objectives", async () => {
  assert.equal((await inspectForgeObjective("court", "a".repeat(64))).reason, "INVALID_FORGE_JOB");
  assert.equal((await inspectForgeObjective("x".repeat(1001), "a".repeat(64))).reason, "INVALID_FORGE_JOB");
  assert.equal((await inspectForgeObjective("valid objective long enough", "bad")).reason, "INVALID_FORGE_JOB");
});
