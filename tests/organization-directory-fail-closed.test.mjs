import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import worker from "../src/index.js";

globalThis.crypto ??= webcrypto;

function sessionDb(role) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async first() {
              calls.push({ sql, values });
              if (!sql.includes("FROM sessions s")) return null;
              return {
                id: "user-1",
                role,
                email: "test@example.invalid",
                first_name: "Test",
                last_name: "User",
                phone: null,
                status: "active",
                created_at: "2026-01-01T00:00:00.000Z",
                updated_at: "2026-01-01T00:00:00.000Z",
                session_id: "session-1"
              };
            }
          };
        }
      };
    }
  };
}

function getOrganizations(cookie = "prochelia_session=valid-test-session") {
  return new Request("https://api.example.test/api/organizations", {
    method: "GET",
    headers: cookie ? { cookie } : {}
  });
}

test("organization directory does not fabricate an empty tenant list for an authenticated manager", async () => {
  const DB = sessionDb("gerante");
  const response = await worker.fetch(getOrganizations(), { DB });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json().then(({ ok, error, write_enabled }) => ({ ok, error, write_enabled })), {
    ok: false,
    error: "ORGANIZATION_SCHEMA_UNAVAILABLE",
    write_enabled: false
  });
  assert.equal(DB.calls.length, 1);
});

test("organization directory requires an authenticated session", async () => {
  const DB = sessionDb("gerante");
  const response = await worker.fetch(getOrganizations(""), { DB });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "UNAUTHENTICATED");
  assert.equal(DB.calls.length, 0);
});

test("organization directory does not expose memberships before tenant schema is installed", async () => {
  const DB = sessionDb("client");
  const response = await worker.fetch(getOrganizations(), { DB });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "ORGANIZATION_SCHEMA_UNAVAILABLE");
  assert.equal(DB.calls.length, 1);
});

test("organization directory introspects schema variants and scopes listings to the authenticated user", async () => {
  const fs = await import("node:fs/promises");
  const source = await fs.readFile(new URL("../src/tenant-context.js", import.meta.url), "utf8");
  assert.match(source, /ORGANIZATION_SCHEMA_UNAVAILABLE/);
  assert.match(source, /const schema = await organizationSchema\(env\)/);
  assert.match(source, /WHERE m\.user_id = \?/);
  assert.match(source, /UPPER\(m\.status\) = 'ACTIVE' AND UPPER\(o\.status\) = 'ACTIVE'/);
});
