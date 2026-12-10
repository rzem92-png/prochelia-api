import test from "node:test";
import assert from "node:assert/strict";
import { enforceCyberShield, handleCyberShieldRoute } from "../src/cyber-shield.js";

const SECRET = "cyber-shield-test-secret-32-bytes-minimum";
const ADMIN = { user: { id: "admin-1", role: "ADMIN" } };

function makeDb({ first = null, all = [] } = {}) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        all: async () => { calls.push({ kind: "all", sql, values: [] }); return { results: all }; },
        first: async () => { calls.push({ kind: "first", sql, values: [] }); return first; },
        run: async () => { calls.push({ kind: "run", sql, values: [] }); return { meta: { changes: 1 } }; },
        bind(...values) {
          return {
            sql,
            values,
            first: async () => { calls.push({ kind: "first", sql, values }); return first; },
            all: async () => { calls.push({ kind: "all", sql, values }); return { results: all }; },
            run: async () => { calls.push({ kind: "run", sql, values }); return { meta: { changes: 1 } }; }
          };
        }
      };
    },
    async batch(statements) {
      const entries = statements.map(({ sql, values }) => ({ sql, values }));
      calls.push({ kind: "batch", statements: entries });
      return entries.map(() => ({ success: true }));
    }
  };
}

function request(path = "/api/anything", options = {}) {
  return new Request("https://preview.example" + path, options);
}

test("Cyber Shield is inert unless the explicit Preview flag is enabled", async () => {
  const db = makeDb();
  const result = await enforceCyberShield(request("/", {
    headers: { "cf-connecting-ip": "203.0.113.10" }
  }), { DB: db, CYBER_SHIELD_HASH_KEY: SECRET });
  assert.equal(result.ok, true);
  assert.equal(db.calls.length, 0);
});

test("enabled enforcement fails closed when D1 or a strong HMAC secret is missing", async () => {
  const noDb = await enforceCyberShield(request(), {
    CYBER_SHIELD_ENABLED: "true",
    CYBER_SHIELD_HASH_KEY: SECRET
  });
  assert.equal(noDb.ok, false);
  assert.equal(noDb.response.status, 503);

  const weakSecret = await enforceCyberShield(request(), {
    CYBER_SHIELD_ENABLED: "true",
    CYBER_SHIELD_HASH_KEY: "too-short",
    DB: makeDb()
  });
  assert.equal(weakSecret.ok, false);
  assert.equal(weakSecret.response.status, 503);
});

test("untrusted X-Forwarded-For is never used as the client IP", async () => {
  const db = makeDb({ first: { reason_code: "BRUTE_FORCE", expires_at: new Date(Date.now() + 60_000).toISOString() } });
  const result = await enforceCyberShield(request("/", {
    headers: { "x-forwarded-for": "203.0.113.10" }
  }), { CYBER_SHIELD_ENABLED: "true", CYBER_SHIELD_HASH_KEY: SECRET, DB: db });
  assert.equal(result.ok, true);
  assert.equal(db.calls.length, 0);
});

test("an active block denies the trusted client with a bounded Retry-After", async () => {
  const db = makeDb({
    first: { reason_code: "BRUTE_FORCE", expires_at: new Date(Date.now() + 60_000).toISOString() }
  });
  const result = await enforceCyberShield(request("/", {
    headers: { "cf-connecting-ip": "203.0.113.10" }
  }), { CYBER_SHIELD_ENABLED: "true", CYBER_SHIELD_HASH_KEY: SECRET, DB: db });
  assert.equal(result.ok, false);
  assert.equal(result.response.status, 403);
  assert.ok(Number(result.response.headers.get("retry-after")) > 0);
  assert.match(db.calls[0].sql, /ip_hash = \?/);
});

test("invalid or non-canonical client IPs are ignored rather than guessed", async () => {
  const db = makeDb();
  const result = await enforceCyberShield(request("/", {
    headers: { "cf-connecting-ip": "203.000.113.010", "x-forwarded-for": "203.0.113.10" }
  }), { CYBER_SHIELD_ENABLED: "true", CYBER_SHIELD_HASH_KEY: SECRET, DB: db });
  assert.equal(result.ok, true);
  assert.equal(db.calls.length, 0);
});

test("IPv6 addresses are canonicalized before HMAC so equivalent forms share one block key", async () => {
  const expandedDb = makeDb();
  await enforceCyberShield(request("/", {
    headers: { "cf-connecting-ip": "2001:0db8:0:0:0:0:0:1" }
  }), { CYBER_SHIELD_ENABLED: "true", CYBER_SHIELD_HASH_KEY: SECRET, DB: expandedDb });

  const compressedDb = makeDb();
  await enforceCyberShield(request("/", {
    headers: { "cf-connecting-ip": "2001:db8::1" }
  }), { CYBER_SHIELD_ENABLED: "true", CYBER_SHIELD_HASH_KEY: SECRET, DB: compressedDb });

  assert.equal(expandedDb.calls[0].values[0], compressedDb.calls[0].values[0]);
});

test("malformed IPv6 metadata is ignored without falling back to X-Forwarded-For", async () => {
  const db = makeDb();
  const result = await enforceCyberShield(request("/", {
    headers: { "cf-connecting-ip": "2001:db8::zz", "x-forwarded-for": "203.0.113.10" }
  }), { CYBER_SHIELD_ENABLED: "true", CYBER_SHIELD_HASH_KEY: SECRET, DB: db });
  assert.equal(result.ok, true);
  assert.equal(db.calls.length, 0);
});

test("block management requires a platform administrator", async () => {
  const db = makeDb();
  const response = await handleCyberShieldRoute(request("/api/security/cyber-shield/blocks"), {
    CYBER_SHIELD_ENABLED: "true", CYBER_SHIELD_HASH_KEY: SECRET, DB: db
  }, null);
  assert.equal(response.status, 401);

  // Bootstrap creates the first platform administrator with role "gerante".
  const bootstrapAdmin = await handleCyberShieldRoute(request("/api/security/cyber-shield/blocks"), {
    CYBER_SHIELD_ENABLED: "true", CYBER_SHIELD_HASH_KEY: SECRET, DB: db
  }, { user: { id: "manager-1", role: "gerante" } });
  assert.equal(bootstrapAdmin.status, 200);

  const normalizedAdmin = await handleCyberShieldRoute(request("/api/security/cyber-shield/blocks"), {
    CYBER_SHIELD_ENABLED: "true", CYBER_SHIELD_HASH_KEY: SECRET, DB: db
  }, { user: { id: "admin-2", role: "Administrateur" } });
  assert.equal(normalizedAdmin.status, 200);

  const providerForbidden = await handleCyberShieldRoute(request("/api/security/cyber-shield/blocks"), {
    CYBER_SHIELD_ENABLED: "true", CYBER_SHIELD_HASH_KEY: SECRET, DB: db
  }, { user: { id: "provider-1", role: "PROVIDER" } });
  assert.equal(providerForbidden.status, 403);

  const tenantOwnerForbidden = await handleCyberShieldRoute(request("/api/security/cyber-shield/blocks"), {
    CYBER_SHIELD_ENABLED: "true", CYBER_SHIELD_HASH_KEY: SECRET, DB: db
  }, { user: { id: "owner-1", role: "OWNER" } });
  assert.equal(tenantOwnerForbidden.status, 403);
});

test("management endpoint fails closed when the feature flag is disabled", async () => {
  const response = await handleCyberShieldRoute(request("/api/security/cyber-shield/blocks"), {}, ADMIN);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { ok: false, error: "CYBER_SHIELD_DISABLED" });
});

test("block creation validates IP, reason, duration and bounded JSON body", async () => {
  const db = makeDb();
  const invalid = await handleCyberShieldRoute(request("/api/security/cyber-shield/blocks", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ip: "not-an-ip", duration_minutes: 999_999, reason_code: "BRUTE_FORCE" })
  }), { CYBER_SHIELD_ENABLED: "true", CYBER_SHIELD_HASH_KEY: SECRET, DB: db }, ADMIN);
  assert.equal(invalid.status, 400);

  const oversized = await handleCyberShieldRoute(request("/api/security/cyber-shield/blocks", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ip: "203.0.113.10", duration_minutes: 60, reason_code: "OTHER", padding: "x".repeat(3000) })
  }), { CYBER_SHIELD_ENABLED: "true", CYBER_SHIELD_HASH_KEY: SECRET, DB: db }, ADMIN);
  assert.equal(oversized.status, 413);
  assert.equal(db.calls.length, 0);
});

test("block creation stores only a keyed digest and records the administrative action", async () => {
  const db = makeDb();
  const response = await handleCyberShieldRoute(request("/api/security/cyber-shield/blocks", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "198.51.100.2" },
    body: JSON.stringify({ ip: "203.0.113.10", duration_minutes: 60, reason_code: "BRUTE_FORCE" })
  }), { CYBER_SHIELD_ENABLED: "true", CYBER_SHIELD_HASH_KEY: SECRET, DB: db }, ADMIN);
  assert.equal(response.status, 201);
  const payload = await response.json();
  assert.match(payload.ip_hash, /^[a-f0-9]{64}$/);
  assert.ok(payload.expires_at);
  assert.equal(db.calls.length, 1);
  assert.equal(db.calls[0].kind, "batch");
  const writes = db.calls[0].statements;
  assert.equal(writes.length, 2);
  assert.ok(writes.every((call) => !call.values.includes("203.0.113.10")));
  assert.ok(writes.some((call) => call.sql.includes("INSERT INTO cyber_ip_blocks")));
  assert.ok(writes.some((call) => call.sql.includes("INSERT INTO cyber_security_events")));
});

test("an administrator cannot block their own trusted edge IP", async () => {
  const db = makeDb();
  const response = await handleCyberShieldRoute(request("/api/security/cyber-shield/blocks", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.10" },
    body: JSON.stringify({ ip: "203.0.113.10", duration_minutes: 60, reason_code: "OTHER" })
  }), { CYBER_SHIELD_ENABLED: "true", CYBER_SHIELD_HASH_KEY: SECRET, DB: db }, ADMIN);
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { ok: false, error: "SELF_BLOCK_FORBIDDEN" });
  assert.equal(db.calls.length, 0);
});

test("management endpoint remains reachable to revoke a block on the administrator's own IP", async () => {
  const db = makeDb({
    first: { reason_code: "BRUTE_FORCE", expires_at: new Date(Date.now() + 60_000).toISOString() }
  });
  const result = await enforceCyberShield(request("/api/security/cyber-shield/blocks", {
    headers: { "cf-connecting-ip": "203.0.113.10" }
  }), { CYBER_SHIELD_ENABLED: "true", CYBER_SHIELD_HASH_KEY: SECRET, DB: db });
  assert.equal(result.ok, true);
  assert.equal(db.calls.length, 0);
});

test("block revocation accepts only the IP selector and writes an audit event", async () => {
  const db = makeDb();
  const response = await handleCyberShieldRoute(request("/api/security/cyber-shield/blocks", {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ip: "203.0.113.10" })
  }), { CYBER_SHIELD_ENABLED: "true", CYBER_SHIELD_HASH_KEY: SECRET, DB: db }, ADMIN);
  assert.equal(response.status, 200);
  assert.equal(db.calls.length, 1);
  assert.equal(db.calls[0].kind, "batch");
  const writes = db.calls[0].statements;
  assert.equal(writes.length, 2);
  assert.ok(writes.some((call) => call.sql.includes("UPDATE cyber_ip_blocks")));
  assert.ok(writes.some((call) => call.values.includes("IP_BLOCK_REVOKED")));
});
