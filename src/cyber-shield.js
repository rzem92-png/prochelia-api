// NEXUS SUPRA CYBER SHIELD — conservative, opt-in IP enforcement.
// Raw IP addresses are used only transiently to compute a keyed digest.
const REASONS = new Set([
  "BRUTE_FORCE",
  "AUTOMATED_ABUSE",
  "CREDENTIAL_STUFFING",
  "SECURITY_INCIDENT",
  "OTHER"
]);
const MANAGEMENT_PATH = "/api/security/cyber-shield/blocks";
const MAX_BODY_BYTES = 2048;

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=UTF-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...headers
    }
  });
}

function clean(value) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeIp(value) {
  const ip = clean(value);
  if (!ip || ip.length > 45) return null;

  if (ip.includes(":")) {
    try {
      const hostname = new URL("http://[" + ip + "]/").hostname;
      if (!hostname.startsWith("[") || !hostname.endsWith("]")) return null;
      const canonical = hostname.slice(1, -1).toLowerCase();
      return /^[0-9a-f:.]+$/.test(canonical) ? canonical : null;
    } catch {
      return null;
    }
  }

  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const octets = [];
  for (const part of parts) {
    if (!/^(0|[1-9][0-9]{0,2})$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    octets.push(String(octet));
  }
  return octets.join(".");
}

async function digestIp(ip, env) {
  const secret = clean(env?.CYBER_SHIELD_HASH_KEY);
  const secretBytes = new TextEncoder().encode(secret);
  if (secretBytes.byteLength < 32) {
    throw new Error("CYBER_SHIELD_HASH_KEY_TOO_SHORT");
  }
  const key = await crypto.subtle.importKey(
    "raw",
    secretBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const digest = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(ip)
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function trustedClientIp(request) {
  // CF-Connecting-IP is the only accepted source. Never trust X-Forwarded-For.
  return normalizeIp(request.headers.get("CF-Connecting-IP"));
}

async function readJsonLimited(request) {
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return { ok: false, status: 413, error: "REQUEST_BODY_TOO_LARGE" };
  }

  const reader = request.body?.getReader();
  if (!reader) return { ok: false, status: 400, error: "INVALID_JSON" };

  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel().catch(() => {});
        return { ok: false, status: 413, error: "REQUEST_BODY_TOO_LARGE" };
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, status: 400, error: "INVALID_JSON" };
  }
}

function eventStatement(env, eventType, ipHash, route, reasonCode, actorUserId, details = {}) {
  return env.DB.prepare(
    `INSERT INTO cyber_security_events
      (id, event_type, ip_hash, route, reason_code, actor_user_id, details_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    crypto.randomUUID(),
    eventType,
    ipHash || null,
    route || null,
    reasonCode || null,
    actorUserId || null,
    JSON.stringify(details)
  );
}

export async function handleCyberShieldRoute(request, env, auth) {
  const url = new URL(request.url);
  if (url.pathname !== MANAGEMENT_PATH) return null;
  if (env?.CYBER_SHIELD_ENABLED !== "true") {
    return json({ ok: false, error: "CYBER_SHIELD_DISABLED" }, 503);
  }
  if (!auth?.user?.id) return json({ ok: false, error: "UNAUTHENTICATED" }, 401);
  const role = String(auth.user.role || "")
    .normalize("NFKD")
    .replace(/[\\u0300-\\u036f]/g, "")
    .trim()
    .toLowerCase();
  // The authenticated user role is the platform role. Organization roles are
  // resolved separately from tenant membership and never authorize this route.
  // Bootstrap creates the initial platform administrator as "gerante".
  const platformAdministratorRoles = new Set([
    "gerante",
    "admin",
    "administrateur"
  ]);
  if (!platformAdministratorRoles.has(role)) {
    return json({ ok: false, error: "FORBIDDEN" }, 403);
  }
  if (!env?.DB?.prepare) return json({ ok: false, error: "DATABASE_UNAVAILABLE" }, 503);
  if (new TextEncoder().encode(clean(env?.CYBER_SHIELD_HASH_KEY)).byteLength < 32) {
    return json({ ok: false, error: "CYBER_SHIELD_HASH_KEY_NOT_CONFIGURED" }, 503);
  }

  if (request.method === "GET") {
    try {
      const rows = await env.DB.prepare(
        `SELECT ip_hash, reason_code, status, created_at, expires_at, revoked_at
           FROM cyber_ip_blocks
          WHERE status = 'ACTIVE' AND datetime(expires_at) > CURRENT_TIMESTAMP
          ORDER BY created_at DESC
          LIMIT 200`
      ).all();
      return json({
        ok: true,
        blocks: rows.results || [],
        ip_values: "NEVER_STORED",
        version: "CYBER-SHIELD-0.2"
      });
    } catch {
      return json({ ok: false, error: "CYBER_SHIELD_STORAGE_UNAVAILABLE" }, 503);
    }
  }

  if (request.method !== "POST" && request.method !== "DELETE") {
    return json(
      { ok: false, error: "METHOD_NOT_ALLOWED" },
      405,
      { allow: "GET, POST, DELETE" }
    );
  }

  const parsed = await readJsonLimited(request);
  if (!parsed.ok) return json({ ok: false, error: parsed.error }, parsed.status);
  const body = parsed.value;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ ok: false, error: "INVALID_JSON" }, 400);
  }

  const ip = normalizeIp(body.ip);
  if (!ip) return json({ ok: false, error: "INVALID_IP" }, 400);

  let ipHash;
  try {
    ipHash = await digestIp(ip, env);
  } catch {
    return json({ ok: false, error: "CYBER_SHIELD_HASH_UNAVAILABLE" }, 503);
  }

  if (request.method === "POST") {
    const allowedKeys = new Set(["ip", "duration_minutes", "reason_code"]);
    if (Object.keys(body).some((key) => !allowedKeys.has(key))) {
      return json({ ok: false, error: "UNEXPECTED_BLOCK_FIELD" }, 400);
    }
    const minutes = Number(body.duration_minutes);
    const reasonCode = clean(body.reason_code).toUpperCase();
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 1440 ||
        !REASONS.has(reasonCode)) {
      return json({
        ok: false,
        error: "INVALID_BLOCK_PARAMETERS",
        allowed_duration_minutes: "5..1440",
        allowed_reason_codes: [...REASONS]
      }, 400);
    }

    const currentIp = trustedClientIp(request);
    if (currentIp && ipHash === await digestIp(currentIp, env)) {
      return json({ ok: false, error: "SELF_BLOCK_FORBIDDEN" }, 409);
    }

    const expiresAt = new Date(Date.now() + minutes * 60_000).toISOString();
    try {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO cyber_ip_blocks
            (ip_hash, reason_code, status, created_by, expires_at)
           VALUES (?, ?, 'ACTIVE', ?, ?)
           ON CONFLICT(ip_hash) DO UPDATE SET
            reason_code = excluded.reason_code,
            status = 'ACTIVE',
            created_by = excluded.created_by,
            created_at = CURRENT_TIMESTAMP,
            expires_at = excluded.expires_at,
            revoked_at = NULL`
        ).bind(ipHash, reasonCode, auth.user.id, expiresAt),
        eventStatement(
          env,
          "IP_BLOCK_CREATED",
          ipHash,
          MANAGEMENT_PATH,
          reasonCode,
          auth.user.id,
          { duration_minutes: minutes }
        )
      ]);
      return json({ ok: true, status: "ACTIVE", ip_hash: ipHash, expires_at: expiresAt, permanent: false }, 201);
    } catch {
      return json({ ok: false, error: "CYBER_SHIELD_STORAGE_UNAVAILABLE" }, 503);
    }
  }

  if (Object.keys(body).some((key) => key !== "ip")) {
    return json({ ok: false, error: "UNEXPECTED_BLOCK_FIELD" }, 400);
  }
  try {
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE cyber_ip_blocks
            SET status = 'REVOKED', revoked_at = CURRENT_TIMESTAMP
          WHERE ip_hash = ? AND status = 'ACTIVE'`
      ).bind(ipHash),
      eventStatement(env, "IP_BLOCK_REVOKED", ipHash, MANAGEMENT_PATH, "ADMIN_UNBLOCK", auth.user.id)
    ]);
    return json({ ok: true, status: "REVOKED" });
  } catch {
    return json({ ok: false, error: "CYBER_SHIELD_STORAGE_UNAVAILABLE" }, 503);
  }
}

export async function enforceCyberShield(request, env) {
  if (new URL(request.url).pathname === MANAGEMENT_PATH) return { ok: true };
  if (env?.CYBER_SHIELD_ENABLED !== "true") return { ok: true };
  if (!env?.DB?.prepare) {
    return { ok: false, response: json({ ok: false, error: "DATABASE_UNAVAILABLE" }, 503) };
  }
  if (new TextEncoder().encode(clean(env?.CYBER_SHIELD_HASH_KEY)).byteLength < 32) {
    return { ok: false, response: json({ ok: false, error: "CYBER_SHIELD_HASH_KEY_NOT_CONFIGURED" }, 503) };
  }

  const ip = trustedClientIp(request);
  // Missing or malformed trusted edge metadata never falls back to spoofable headers.
  if (!ip) return { ok: true };

  try {
    const ipHash = await digestIp(ip, env);
    const block = await env.DB.prepare(
      `SELECT reason_code, expires_at
         FROM cyber_ip_blocks
        WHERE ip_hash = ?
          AND status = 'ACTIVE'
          AND datetime(expires_at) > CURRENT_TIMESTAMP
        LIMIT 1`
    ).bind(ipHash).first();
    if (!block) return { ok: true };

    const retryAfter = Math.max(1, Math.ceil((Date.parse(block.expires_at) - Date.now()) / 1000));
    return {
      ok: false,
      response: json(
        { ok: false, error: "IP_TEMPORARILY_BLOCKED", reason_code: block.reason_code, retry_after_seconds: retryAfter },
        403,
        { "retry-after": String(retryAfter) }
      )
    };
  } catch {
    return {
      ok: false,
      response: json({ ok: false, error: "CYBER_SHIELD_STORAGE_UNAVAILABLE" }, 503)
    };
  }
}
