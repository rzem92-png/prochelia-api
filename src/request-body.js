/**
 * Read and parse a JSON request body with an enforced byte limit.
 * The stream is bounded even when Content-Length is absent or inaccurate.
 */
export async function readJsonBodyLimited(request, maxBytes = 8192) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new TypeError("maxBytes must be a positive safe integer");
  }

  const declared = request.headers.get("content-length");
  if (declared !== null) {
    if (!/^(0|[1-9][0-9]*)$/.test(declared)) {
      return { ok: false, status: 400, error: "INVALID_CONTENT_LENGTH" };
    }
    if (Number(declared) > maxBytes) {
      return { ok: false, status: 413, error: "BODY_TOO_LARGE" };
    }
  }

  if (!request.body) {
    return { ok: false, status: 400, error: "INVALID_JSON" };
  }

  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return { ok: false, status: 413, error: "BODY_TOO_LARGE" };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400, error: "INVALID_JSON" };
  } finally {
    try { reader.releaseLock(); } catch {}
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { ok: true, value: JSON.parse(source) };
  } catch {
    return { ok: false, status: 400, error: "INVALID_JSON" };
  }
}
