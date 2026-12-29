/**
 * FORGE advisory-result integrity contract.
 * The bridge's claimed digest is never trusted: recompute it at the storage boundary.
 */
export async function inspectAdvisoryResult(result, claimedHash) {
  if (!result || typeof result !== "object" || Array.isArray(result) ||
      typeof claimedHash !== "string" || !/^[a-f0-9]{64}$/.test(claimedHash)) {
    return { ok: false, reason: "FORGE_ADVISORY_RESULT_INVALID" };
  }
  let serialized;
  try {
    serialized = JSON.stringify(result);
  } catch {
    return { ok: false, reason: "FORGE_ADVISORY_RESULT_INVALID" };
  }
  if (typeof serialized !== "string") {
    return { ok: false, reason: "FORGE_ADVISORY_RESULT_INVALID" };
  }
  const bytes = new TextEncoder().encode(serialized);
  if (bytes.byteLength > 16384) {
    return { ok: false, reason: "FORGE_ADVISORY_RESULT_TOO_LARGE" };
  }
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const actualHash = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0")).join("");
  if (actualHash !== claimedHash) {
    return { ok: false, reason: "FORGE_ADVISORY_RESULT_HASH_MISMATCH" };
  }
  return { ok: true, serialized, hash: actualHash, byteLength: bytes.byteLength };
}

/** A terminal advisory result is immutable; only an exact retry is idempotent. */
export function isExactAdvisoryReplay(existing, candidate) {
  return Boolean(existing && candidate &&
    existing.status === "ADVISORY_READY" &&
    candidate.status === "ADVISORY_READY" &&
    typeof existing.result_hash === "string" &&
    existing.result_hash === candidate.result_hash &&
    typeof existing.result_json === "string" &&
    existing.result_json === candidate.result_json);
}
