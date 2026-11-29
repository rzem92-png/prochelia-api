const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const WINDOW_SECONDS = 60;

function isSensitivePath(path) {
  return path.startsWith("/api/auth/") ||
    path.startsWith("/api/security/") ||
    path.startsWith("/api/payments/") ||
    path.startsWith("/api/support/") ||
    path === "/api/complaints" ||
    path === "/api/jobs/process" ||
    path === "/api/system/backup/run";
}

async function hashSubject(ip, route) {
  const bytes = new TextEncoder().encode(ip + "|" + route);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
}

/**
 * Production request limiter. It performs no schema DDL and uses a single
 * atomic UPSERT/RETURNING statement so concurrent requests cannot race the
 * counter. Only the Cloudflare edge-provided CF-Connecting-IP is accepted;
 * X-Forwarded-For is intentionally ignored.
 */
export async function productionRateLimit(request, env, json, version, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!MUTATING_METHODS.has(String(request.method || "").toUpperCase())) return { ok: true };

  const path = new URL(request.url).pathname;
  const sensitive = isSensitivePath(path);
  const limit = sensitive ? 20 : 120;
  const ip = request.headers.get("CF-Connecting-IP")?.trim() || "";
  if (!ip || ip.length > 128 || ip.includes(",")) {
    return { ok: false, response: json({
      ok: false, error: "RATE_LIMIT_TRUSTED_IP_UNAVAILABLE", version
    }, 503, { "retry-after": "5" }) };
  }
  if (!env?.DB || typeof env.DB.prepare !== "function") {
    return { ok: false, response: json({
      ok: false, error: "RATE_LIMIT_STORAGE_UNAVAILABLE", version
    }, 503, { "retry-after": "5" }) };
  }

  const bucket = (sensitive ? "SENSITIVE" : "GENERAL") + ":" + path;
  const start = new Date(Math.floor(nowSeconds / WINDOW_SECONDS) * WINDOW_SECONDS * 1000).toISOString();
  try {
    const subject = await hashSubject(ip, path);
    const row = await env.DB.prepare(`INSERT INTO security_rate_limits
      (id,bucket,subject_hash,window_start,request_count)
      VALUES(?,?,?,?,1)
      ON CONFLICT(bucket,subject_hash,window_start)
      DO UPDATE SET request_count=security_rate_limits.request_count+1
      RETURNING request_count`)
      .bind(crypto.randomUUID(), bucket, subject, start).first();
    const count = Number(row?.request_count);
    if (!Number.isSafeInteger(count) || count < 1) throw new Error("RATE_LIMIT_COUNTER_INVALID");
    if (count > limit) {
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
