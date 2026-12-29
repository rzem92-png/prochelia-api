import test from "node:test";
import assert from "node:assert/strict";
import { inspectAdvisoryResult, isExactAdvisoryReplay } from "../src/forge/advisory-integrity.js";

async function hash(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value)));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

test("advisory result integrity recomputes and accepts the exact SHA-256", async () => {
  const result = { summary: "Review complete", execution_enabled: false };
  const claimed = await hash(result);
  const inspected = await inspectAdvisoryResult(result, claimed);
  assert.equal(inspected.ok, true);
  assert.equal(inspected.hash, claimed);
  assert.equal(inspected.serialized, JSON.stringify(result));
});

test("advisory result integrity rejects caller-supplied digest mismatch", async () => {
  const result = { summary: "Review complete", execution_enabled: false };
  const inspected = await inspectAdvisoryResult(result, "a".repeat(64));
  assert.equal(inspected.ok, false);
  assert.equal(inspected.reason, "FORGE_ADVISORY_RESULT_HASH_MISMATCH");
});

test("advisory result integrity rejects malformed and oversized payloads", async () => {
  assert.equal((await inspectAdvisoryResult(null, "a".repeat(64))).reason,
    "FORGE_ADVISORY_RESULT_INVALID");
  const huge = { summary: "x".repeat(17000) };
  assert.equal((await inspectAdvisoryResult(huge, await hash(huge))).reason,
    "FORGE_ADVISORY_RESULT_TOO_LARGE");
});

test("ADVISORY_READY accepts only exact idempotent replay and cannot be rewritten", () => {
  const existing = {
    status: "ADVISORY_READY",
    result_hash: "a".repeat(64),
    result_json: '{"summary":"original"}'
  };
  assert.equal(isExactAdvisoryReplay(existing, { ...existing }), true);
  assert.equal(isExactAdvisoryReplay(existing, {
    ...existing, result_json: '{"summary":"rewritten"}'
  }), false);
  assert.equal(isExactAdvisoryReplay(existing, {
    ...existing, result_hash: "b".repeat(64)
  }), false);
  assert.equal(isExactAdvisoryReplay(existing, {
    ...existing, status: "FAILED"
  }), false);
});
