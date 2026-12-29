import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes, webcrypto } from "node:crypto";
import worker, { updateLanguagePreference } from "../src/index.js";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

function makeRequest(body) {
  return new Request("https://api.example.test/api/auth/language", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
}

function makeEnv(initial = "fr") {
  let stored = initial;
  const env = {
    DB: {
      prepare(sql) {
        return {
          bind(...values) {
            return {
              async run() {
                if (sql.startsWith("UPDATE users SET preferred_language")) stored = values[0];
                return { meta: { changes: 1 } };
              },
              async first() {
                return { preferred_language: stored };
              }
            };
          }
        };
      }
    }
  };
  return { env, getStored: () => stored };
}

const authenticated = async () => ({ user: { id: "synthetic-user-1" } });

test("language preference requires an authenticated account", async () => {
  const { env } = makeEnv();
  const response = await updateLanguagePreference(makeRequest({ language: "fr" }), env, async () => null);
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "UNAUTHENTICATED");
});

test("language preference rejects unknown codes and extra fields", async () => {
  const { env } = makeEnv();
  const unknown = await updateLanguagePreference(makeRequest({ language: "zz" }), env, authenticated);
  assert.equal(unknown.status, 400);
  assert.equal((await unknown.json()).error, "UNSUPPORTED_LANGUAGE");
  const extra = await updateLanguagePreference(makeRequest({ language: "fr", organization_id: "other-org" }), env, authenticated);
  assert.equal(extra.status, 400);
});

test("language preference persists supported African and regional language codes for the account", async () => {
  const { env, getStored } = makeEnv();
  for (const language of ["kab", "ary", "zgh", "tzm", "rif", "shi", "wo", "sw", "pt-br", "zh-hant"]) {
    const response = await updateLanguagePreference(makeRequest({ language }), env, authenticated);
    assert.equal(response.status, 200, language);
    assert.deepEqual(await response.json(), { ok: true, version: "V14.3.0-PREPRODUCTION-2026-10-19", preferred_language: language });
    assert.equal(getStored(), language);
  }
});

test("language preference fails closed when migration 0033 is not yet available", async () => {
  const env = { DB: { prepare() { throw new Error("no such column: preferred_language"); } } };
  const response = await updateLanguagePreference(makeRequest({ language: "fr" }), env, authenticated);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "LANGUAGE_PREFERENCE_NOT_READY");
});

test("authenticated Worker restores and persists independent language preferences across sessions", async () => {
  const database = new DatabaseSync(":memory:");
  try {
    database.exec("PRAGMA foreign_keys=ON");
    const directory = new URL("../migrations-preview-canonical/", import.meta.url);
    const files = (await readdir(directory)).filter(name => /^[0-9]{4}_.+\.sql$/.test(name)).sort();
    assert.equal(files.length, 34, "canonical Preview migration chain 0000–0033");
    for (const file of files) database.exec(await readFile(new URL(file, directory), "utf8"));

    const tokens = {
      a: randomBytes(32).toString("base64url"),
      b: randomBytes(32).toString("base64url")
    };
    for (const [key, id] of [["a", "language-user-a"], ["b", "language-user-b"]]) {
      database.prepare(
        "INSERT INTO users(id,role,email,first_name,last_name,password_hash,status) VALUES(?,?,?,?,?,?, 'active')"
      ).run(id, "client", id + "@example.invalid", "Test", id, "TEST_ONLY");
      database.prepare(
        "INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,?)"
      ).run(
        "language-session-" + key,
        id,
        createHash("sha256").update(tokens[key]).digest("base64url"),
        "2099-01-01T00:00:00.000Z"
      );
    }

    const env = {
      DB: {
        prepare(sql) {
          return {
            values: [],
            bind(...values) { this.values = values; return this; },
            async run() {
              const result = database.prepare(sql).run(...this.values);
              return { success: true, meta: { changes: Number(result.changes) } };
            },
            async first() {
              return database.prepare(sql).get(...this.values) ?? null;
            },
            async all() {
              return { results: database.prepare(sql).all(...this.values) };
            }
          };
        }
      }
    };
    const call = async (key, method, body) => {
      const headers = new Headers({ cookie: "prochelia_session=" + tokens[key] });
      if (body !== undefined) headers.set("content-type", "application/json");
      const response = await worker.fetch(new Request("https://api.example.test" +
        (method === "GET" ? "/api/auth/me" : "/api/auth/language"), {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body)
      }), env);
      return { response, payload: await response.json() };
    };

    const initialA = await call("a", "GET");
    const initialB = await call("b", "GET");
    assert.equal(initialA.response.status, 200);
    assert.equal(initialB.response.status, 200);
    assert.equal(initialA.payload.user.preferred_language, "fr");
    assert.equal(initialB.payload.user.preferred_language, "fr");

    const changedA = await call("a", "PATCH", { language: "kab" });
    assert.equal(changedA.response.status, 200, JSON.stringify(changedA.payload));
    const restoredA = await call("a", "GET");
    const untouchedB = await call("b", "GET");
    assert.equal(restoredA.payload.user.preferred_language, "kab");
    assert.equal(untouchedB.payload.user.preferred_language, "fr");

    const changedB = await call("b", "PATCH", { language: "wo" });
    assert.equal(changedB.response.status, 200, JSON.stringify(changedB.payload));
    assert.equal((await call("a", "GET")).payload.user.preferred_language, "kab");
    assert.equal((await call("b", "GET")).payload.user.preferred_language, "wo");
  } finally {
    database.close();
  }
});
