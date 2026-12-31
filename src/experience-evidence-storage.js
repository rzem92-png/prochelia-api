const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = new Map([
  ["application/pdf", { ext: "pdf", magic: (b) => b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d }],
  ["image/png", { ext: "png", magic: (b) => b.length >= 8 && [137,80,78,71,13,10,26,10].every((v,i) => b[i] === v) }],
  ["image/jpeg", { ext: "jpg", magic: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff }]
]);

export async function storeTraceEvidenceQuarantined({ bucket, tenantId, missionId, evidenceId, bytes, contentType }) {
  if (!bucket || typeof bucket.put !== "function") throw new Error("TRACE_STORAGE_UNAVAILABLE");
  for (const [value, name] of [[tenantId,"tenant"],[missionId,"mission"],[evidenceId,"evidence"]]) {
    if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(value)) throw new Error("INVALID_" + name.toUpperCase() + "_ID");
  }
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 1 || bytes.byteLength > MAX_BYTES) throw new Error("INVALID_EVIDENCE_SIZE");
  const rule = ALLOWED.get(String(contentType || "").toLowerCase());
  if (!rule || !rule.magic(bytes)) throw new Error("UNSUPPORTED_OR_MISMATCHED_EVIDENCE_TYPE");
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const sha256 = Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2,"0")).join("");
  const key = `quarantine/trace/${tenantId}/${missionId}/${evidenceId}.${rule.ext}`;
  await bucket.put(key, bytes, {
    httpMetadata: { contentType: "application/octet-stream", contentDisposition: "attachment", cacheControl: "private, no-store" },
    customMetadata: { tenantId, missionId, evidenceId, sha256, state: "quarantined", declaredType: contentType.toLowerCase() }
  });
  return { key, sha256, size: bytes.byteLength, state: "quarantined", contentType: contentType.toLowerCase() };
}

export const TRACE_EVIDENCE_MAX_BYTES = MAX_BYTES;
