/** Verify the objective digest at the Durable Object storage boundary. */
export async function inspectForgeObjective(objective, claimedHash) {
  if (typeof objective !== "string" || objective.trim().length < 12 ||
      objective.length > 1000 ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(objective) ||
      typeof claimedHash !== "string" || !/^[a-f0-9]{64}$/.test(claimedHash)) {
    return { ok: false, reason: "INVALID_FORGE_JOB" };
  }
  const bytes = new TextEncoder().encode(objective);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const actualHash = [...new Uint8Array(digest)]
    .map(byte => byte.toString(16).padStart(2, "0")).join("");
  return actualHash === claimedHash
    ? { ok: true, hash: actualHash }
    : { ok: false, reason: "FORGE_OBJECTIVE_HASH_MISMATCH" };
}
