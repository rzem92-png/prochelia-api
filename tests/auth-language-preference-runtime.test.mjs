import test from "node:test";
import assert from "node:assert/strict";
import { getPreferredLanguage, updateLanguagePreference } from "../src/index.js";

function request(method = "PATCH", body = { language: "fr" }) {
  return new Request("https://api.example.test/api/auth/language", {
    method,
    headers: { "content-type": "application/json" },
    body: method === "GET" || method === "HEAD" || body === undefined ? undefined : JSON.stringify(body)
  });
}

const authenticated = async () => ({ user: { id: "synthetic-account-user" } });

function makeDb({ missingColumn = false } = {}) {
  const writes = [];
  return {
    writes,
    prepare(sql) {
      if (missingColumn) throw new Error("no such column: preferred_language");
      return {
        bind(...values) {
          return {
            async run() {
              writes.push({ sql, values });
              return { meta: { changes: 1 } };
            },
            async first() {
              return { preferred_language: "kab" };
            }
          };
        }
      };
    }
  };
}

test("language preference read falls back to French before migration 0033", async () => {
  const env = { DB: { prepare() { throw new Error("no such column: preferred_language"); } } };
  assert.equal(await getPreferredLanguage(env, "synthetic-account-user"), "fr");
});

test("language preference read accepts a supported stored language", async () => {
  const env = { DB: { prepare() { return { bind() { return { async first() { return { preferred_language: "kab" }; } }; } }; } } };
  assert.equal(await getPreferredLanguage(env, "synthetic-account-user"), "kab");
});

test("language update requires an authenticated account", async () => {
  const response = await updateLanguagePreference(request(), { DB: makeDb() }, async () => null);
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "UNAUTHENTICATED");
});

test("language update rejects unsupported codes and unexpected fields", async () => {
  const env = { DB: makeDb() };
  const unsupported = await updateLanguagePreference(request("PATCH", { language: "zz" }), env, authenticated);
  assert.equal(unsupported.status, 400);
  const extra = await updateLanguagePreference(request("PATCH", { language: "fr", organization_id: "other-tenant" }), env, authenticated);
  assert.equal(extra.status, 400);
});

test("language update persists only the authenticated user's language", async () => {
  const DB = makeDb();
  const response = await updateLanguagePreference(request("PATCH", { language: "ary" }), { DB }, authenticated);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).preferred_language, "ary");
  assert.deepEqual(DB.writes[0].values, ["ary", "synthetic-account-user"]);
});

test("language update fails closed while migration 0033 is absent", async () => {
  const response = await updateLanguagePreference(request(), { DB: makeDb({ missingColumn: true }) }, authenticated);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "LANGUAGE_PREFERENCE_NOT_READY");
});

test("language update rejects non-PATCH methods", async () => {
  const response = await updateLanguagePreference(request("GET", undefined), { DB: makeDb() }, authenticated);
  assert.equal(response.status, 405);
});