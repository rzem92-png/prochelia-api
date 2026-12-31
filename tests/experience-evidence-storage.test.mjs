import test from "node:test";
import assert from "node:assert/strict";
import { storeTraceEvidenceQuarantined, TRACE_EVIDENCE_MAX_BYTES } from "../src/experience-evidence-storage.js";

const scope = { tenantId: "tenant_a", missionId: "mission_1", evidenceId: "proof_1" };
const pdf = new Uint8Array([0x25,0x50,0x44,0x46,0x2d,0x31,0x2e,0x37]);

test("TRACE object is stored privately under a tenant-scoped quarantine key with a digest", async () => {
  let saved;
  const result = await storeTraceEvidenceQuarantined({ ...scope, bucket: { async put(...args) { saved = args; } }, bytes: pdf, contentType: "application/pdf" });
  assert.match(result.key, /^quarantine\/trace\/tenant_a\/mission_1\/proof_1\.pdf$/);
  assert.equal(result.state, "quarantined");
  assert.equal(result.sha256.length, 64);
  assert.equal(saved[2].httpMetadata.contentType, "application/octet-stream");
  assert.equal(saved[2].customMetadata.state, "quarantined");
  assert.equal(saved[2].customMetadata.sha256, result.sha256);
});

test("TRACE upload fails closed when storage binding is missing", async () => {
  await assert.rejects(() => storeTraceEvidenceQuarantined({ ...scope, bucket: null, bytes: pdf, contentType: "application/pdf" }), /TRACE_STORAGE_UNAVAILABLE/);
});

test("TRACE upload rejects invalid scope, spoofed type and oversized content before R2 put", async () => {
  let writes = 0;
  const bucket = { async put() { writes++; } };
  await assert.rejects(() => storeTraceEvidenceQuarantined({ ...scope, tenantId: "../other", bucket, bytes: pdf, contentType: "application/pdf" }), /INVALID_TENANT_ID/);
  await assert.rejects(() => storeTraceEvidenceQuarantined({ ...scope, bucket, bytes: pdf, contentType: "image/png" }), /UNSUPPORTED_OR_MISMATCHED_EVIDENCE_TYPE/);
  await assert.rejects(() => storeTraceEvidenceQuarantined({ ...scope, bucket, bytes: new Uint8Array(TRACE_EVIDENCE_MAX_BYTES + 1), contentType: "application/pdf" }), /INVALID_EVIDENCE_SIZE/);
  assert.equal(writes, 0);
});
