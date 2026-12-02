import { normalizeCanonicalApiPath } from "./canonical-route-path.js";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const WINDOW_SECONDS = 60;

// Parse and normalize edge IP values before hashing. This rejects malformed
// strings and ensures alternate IPv6 spellings share the same rate-limit key.
function normalizeIPv4(value) {
  const parts = value.split(".");
  if (parts.length !== 4) return null;
  const nums = [];
  for (const part of parts) {
    if (!/^(0|[1-9]\d{0,2})$/.test(part)) return null;
    const n = Number(part);
    if (n > 255) return null;
    nums.push(n);
  }
  return nums.join(".");
}

function normalizeIPv6(value) {
  if (!value || value.includes("%") || value.startsWith("[") || value.endsWith("]")) return null;
  let input = value.toLowerCase();
  if (input.includes(".")) {
    const lastColon = input.lastIndexOf(":");
    if (lastColon < 0) return null;
    const ipv4 = normalizeIPv4(input.slice(lastColon + 1));
    if (!ipv4) return null;
    const octets = ipv4.split(".").map(Number);
    input = input.slice(0, lastColon + 1) + ((octets[0] << 8) | octets[1]).toString(16) + ":" +
      ((octets[2] << 8) | octets[3]).toString(16);
  }
  if (!/^[0-9a-f:]+$/.test(input) || input.includes(":::")) return null;
  const compressed = input.includes("::");
  if (compressed && input.indexOf("::") !== input.lastIndexOf("::")) return null;
  if (!compressed && (input.startsWith(":") || input.endsWith(":"))) return null;
  const [leftText, rightText] = compressed ? input.split("::") : [input, ""];
  const left = leftText ? leftText.split(":") : [];
  const right = rightText ? rightText.split(":") : [];
  if ([...left, ...right].some(group => !/^[0-9a-f]{1,4}$/.test(group))) return null;
  const missing = 8 - left.length - right.length;
  if (compressed ? missing < 1 : missing !== 0) return null;
  const groups = [...left, ...Array(missing).fill("0"), ...right].map(g => parseInt(g, 16));
  if (groups.length !== 8) return null;
  // IPv4-mapped IPv6 must share the same limiter identity as native IPv4.
  if (groups.slice(0,5).every(g => g === 0) && groups[5] === 0xffff) {
    return `${groups[6] >> 8}.${groups[6] & 255}.${groups[7] >> 8}.${groups[7] & 255}`;
  }
  return groups.map(g => g.toString(16)).join(":");
}

function normalizeIP(value) {
  if (typeof value !== "string") return null;
  const ip = value.trim();
  if (ip.includes(",")) return null;
  if (ip.includes(":")) return normalizeIPv6(ip);
  return normalizeIPv4(ip);
}
const EXPLICIT_SENSITIVE_FAMILIES = new Map([
  ["/api/cases", "SENSITIVE:OPERATIONS"],
  ["/api/cases/approve", "SENSITIVE:OPERATIONS"],
  ["/api/ops/case/execute", "SENSITIVE:OPERATIONS"],
  ["/api/ops/outbox/process", "SENSITIVE:OPERATIONS"],
  ["/api/finance/forecast", "SENSITIVE:FINANCE"],
  ["/api/finance/export", "SENSITIVE:FINANCE"],
  ["/api/finance/entry", "SENSITIVE:FINANCE"],
  ["/api/finance/problem", "SENSITIVE:FINANCE"],
  ["/api/finance/problem/resolve", "SENSITIVE:FINANCE"],
  ["/api/pricing/quote", "SENSITIVE:COMMERCIAL"],
  ["/api/strategic/promotions", "SENSITIVE:COMMERCIAL"],
  ["/api/strategic/promotions/recommend", "SENSITIVE:COMMERCIAL"],
  ["/api/strategic/promotions/activate", "SENSITIVE:COMMERCIAL"],
  ["/api/settings/phase", "SENSITIVE:CONFIGURATION"],
  ["/api/metiers/suggest", "SENSITIVE:CONFIGURATION"],
  ["/api/clients/score", "SENSITIVE:PERSONAL_DATA"],
  ["/api/loyalty/update", "SENSITIVE:PERSONAL_DATA"],
  ["/api/quality", "SENSITIVE:PERSONAL_DATA"],
  ["/api/copilot/commercial/prospect", "SENSITIVE:PERSONAL_DATA"],
  ["/api/copilot/commercial/prospect-sheet", "SENSITIVE:PERSONAL_DATA"],
  ["/api/copilot/recruitment/candidate", "SENSITIVE:PERSONAL_DATA"]
]);

function isSensitivePath(path) {
  return EXPLICIT_SENSITIVE_FAMILIES.has(path) || path.startsWith("/api/auth/") ||
    path.startsWith("/api/security/") ||
    path.startsWith("/api/payments/") ||
    path.startsWith("/api/support/") ||
    path === "/api/complaints" ||
    path === "/api/jobs/process" ||
    path === "/api/system/backup/run";
}

function sensitiveFamily(path) {
  const explicitFamily = EXPLICIT_SENSITIVE_FAMILIES.get(path);
  if (explicitFamily) return explicitFamily;
  if (path.startsWith("/api/auth/")) return "SENSITIVE:AUTH";
  if (path.startsWith("/api/security/")) return "SENSITIVE:SECURITY";
  if (path.startsWith("/api/payments/")) return "SENSITIVE:PAYMENTS";
  if (path.startsWith("/api/support/")) return "SENSITIVE:SUPPORT";
  if (path === "/api/complaints") return "SENSITIVE:COMPLAINTS";
  if (path === "/api/jobs/process") return "SENSITIVE:JOBS";
  if (path === "/api/system/backup/run") return "SENSITIVE:BACKUP";
  return "SENSITIVE:OTHER";
}

async function hashSubject(ip, secret) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const digest = await crypto.subtle.sign("HMAC", key, encoder.encode(ip));
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
}

/**
 * Production request limiter. It performs no schema DDL and uses a single
 * atomic UPSERT/RETURNING statement so concurrent requests cannot race the
 * counter. The subject is HMAC-SHA-256 keyed by RATE_LIMIT_HASH_SECRET. Only
 * the Cloudflare edge-provided CF-Connecting-IP is accepted;
 * X-Forwarded-For is intentionally ignored.
 */
export async function productionRateLimit(request, env, json, version, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!MUTATING_METHODS.has(String(request.method || "").toUpperCase())) return { ok: true };

  const path = normalizeCanonicalApiPath(new URL(request.url).pathname);
  if (!path) return { ok: false, response: json({ ok: false, error: "RATE_LIMIT_INVALID_PATH", version }, 503, { "retry-after": "5" }) };
  const sensitive = isSensitivePath(path);
  const limit = sensitive ? 20 : 120;
  const rawIp = request.headers.get("CF-Connecting-IP") || "";
  const ip = normalizeIP(rawIp);
  if (!ip || rawIp.length > 128) {
    return { ok: false, response: json({
      ok: false, error: "RATE_LIMIT_TRUSTED_IP_UNAVAILABLE", version
    }, 503, { "retry-after": "5" }) };
  }
  const hashSecret = env?.RATE_LIMIT_HASH_SECRET;
  if (typeof hashSecret !== "string" || hashSecret.length < 32 || hashSecret.length > 512) {
    return { ok: false, response: json({
      ok: false, error: "RATE_LIMIT_HASH_KEY_UNAVAILABLE", version
    }, 503, { "retry-after": "5" }) };
  }
  if (!env?.DB || typeof env.DB.prepare !== "function") {
    return { ok: false, response: json({
      ok: false, error: "RATE_LIMIT_STORAGE_UNAVAILABLE", version
    }, 503, { "retry-after": "5" }) };
  }

  const familyBucket = sensitive ? sensitiveFamily(path) : "GENERAL";
  // Never persist raw request paths as bucket keys: arbitrary path rotation
  // otherwise creates unbounded unique D1 rows. One family counter is sufficient.
  const start = new Date(Math.floor(nowSeconds / WINDOW_SECONDS) * WINDOW_SECONDS * 1000).toISOString();
  try {
    const subject = await hashSubject(ip, hashSecret);
    const row = await env.DB.prepare(`INSERT INTO security_rate_limits
      (id,bucket,subject_hash,window_start,request_count)
      VALUES(?,?,?,?,1)
      ON CONFLICT(bucket,subject_hash,window_start)
      DO UPDATE SET request_count=security_rate_limits.request_count+1
      RETURNING bucket,request_count`)
      .bind(crypto.randomUUID(), familyBucket, subject, start).first();
    const familyCount = Number(row?.request_count);
    if (!Number.isSafeInteger(familyCount) || familyCount < 1) throw new Error("RATE_LIMIT_COUNTER_INVALID");
    if (familyCount > limit) {
      const retryAfter = Math.max(1, WINDOW_SECONDS - (nowSeconds % WINDOW_SECONDS));
      return { ok: false, response: json({
        ok: false, error: "RATE_LIMITED", version, retry_after_seconds: retryAfter
      }, 429, { "retry-after": String(retryAfter) }) };
    }
    return { ok: true };
  } catch {
    // Protected mutating requests fail closed if the limiter cannot atomically
    // record a hit. Do not create tables or indexes in the request path.
    return { ok: false, response: json({
      ok: false, error: "RATE_LIMIT_STORAGE_UNAVAILABLE", version
    }, 503, { "retry-after": "5" }) };
  }
}
