import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

test("UI config is authenticated and bound to the session role", () => {
  const start = source.indexOf("async function interfaceConfigEndpoint(request,env)");
  assert.ok(start >= 0, "interfaceConfigEndpoint must exist");
  const end = source.indexOf("\nasync function ", start + 1);
  const body = source.slice(start, end < 0 ? source.length : end);

  assert.match(body, /requireAuthRole\(request,env,\['gerante','entreprise','client','intervenant'\]\)/,
    "only authenticated platform roles may retrieve UI configuration");
  assert.match(body, /supportRoleNormalize\(gate\.auth\.user\.role\)/,
    "the role must come from the authenticated session");
  assert.doesNotMatch(body, /searchParams|get\(['"]role['"]\)/,
    "a caller-supplied role selector must not be trusted");
  assert.match(body, /const config=PROCHELIA_UI\[role\]/,
    "only the current session's interface may be returned");
  assert.doesNotMatch(body, /interfaces:PROCHELIA_UI/,
    "the endpoint must not enumerate every role's interface");
  assert.match(body, /UI_CONFIG_FORBIDDEN/,
    "unknown or unsupported roles must fail closed");
});

import worker from "../src/index.js";

test("UI config rejects anonymous callers even when they request a privileged role", async () => {
  const statements = [];
  const DB = {
    prepare(sql) {
      statements.push(sql);
      throw new Error("UNEXPECTED_DATABASE_QUERY");
    }
  };
  const response = await worker.fetch(
    new Request("https://example.test/api/ui/config?role=GERANTE"),
    { DB }
  );
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "UNAUTHENTICATED");
  assert.equal(statements.length, 0,
    "missing session must be rejected before any database query");
});

test("UI config ignores requested role and returns only the authenticated user's interface", async () => {
  const token = "opaque-test-session-token";
  let statement = "";
  let bound = [];
  const DB = {
    prepare(sql) {
      statement = sql;
      return {
        bind(...values) {
          bound = values;
          return {
            async first() {
              return {
                id: "user-client-1",
                role: "client",
                email: "client@example.test",
                first_name: "Client",
                last_name: "Test",
                phone: null,
                status: "active",
                created_at: "2026-01-01",
                updated_at: "2026-01-01",
                session_id: "session-client-1"
              };
            }
          };
        }
      };
    }
  };
  const response = await worker.fetch(
    new Request("https://example.test/api/ui/config?role=GERANTE", {
      headers: { cookie: "prochelia_session=" + token }
    }),
    { DB }
  );
  assert.equal(response.status, 200, await response.clone().text());
  const payload = await response.json();
  assert.equal(payload.role, "CLIENT");
  assert.equal(payload.config.label, "Client");
  assert.equal(Object.hasOwn(payload, "interfaces"), false);
  assert.equal(JSON.stringify(payload).includes("Gérante"), false);
  assert.match(statement, /s\.token_hash\s*=\s*\?/);
  assert.equal(bound.length, 1);
  assert.notEqual(bound[0], token, "session token must be hashed before lookup");
  assert.match(bound[0], /^[A-Za-z0-9_-]{43}$/);
});
