/**
 * Shared canonical API path policy for pre-dispatch containment and rate-limit
 * family classification. Keep this as the single source of truth so aliases
 * cannot be classified differently by adjacent security layers.
 */
const MAX_CANONICAL_PATH_LENGTH = 2048;
const MAX_DECODE_PASSES = 4;

export function normalizeCanonicalApiPath(pathname) {
  if (typeof pathname !== "string" || pathname.length > MAX_CANONICAL_PATH_LENGTH) return null;
  let value = pathname;
  try {
    for (let pass = 0; pass < MAX_DECODE_PASSES; pass++) {
      const decoded = decodeURIComponent(value);
      if (decoded === value) break;
      value = decoded;
    }
  } catch {
    return null;
  }
  if (/%[0-9a-f]{2}/i.test(value) || value.includes("\\") || value.includes(String.fromCharCode(0))) return null;
  const segments = [];
  for (const segment of value.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") segments.pop();
    else segments.push(segment);
  }
  return ("/" + segments.join("/")).toLowerCase();
}
