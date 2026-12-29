import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("authenticated language preference supports an extensible registry of 100+ locale tags", () => {
  const match = source.match(/const SUPPORTED_ACCOUNT_LANGUAGES = new Set\(\[([\s\S]*?)\]\)/);
  assert.ok(match, "API language allowlist must be explicit");
  const languages = JSON.parse("[" + match[1] + "]");
  assert.equal(languages.length, 171, "the API allowlist must match the 171-option frontend registry");
  assert.equal(new Set(languages).size, languages.length, "locale tags must be unique");
  for (const code of ["fr","en","ar","kab","ary","zgh","tzm","rif","shi","wo","sw","ha","yo","ig","am","so","ln","bm","ff","zu","xh"]) assert.ok(languages.includes(code), "missing " + code);
  assert.match(source, /export async function updateLanguagePreference\(request, env, resolveSession = getSessionUser\)/);
  assert.match(source, /UPDATE users SET preferred_language = \?, updated_at = CURRENT_TIMESTAMP WHERE id = \? AND status = 'active'/);
  assert.match(source, /url\.pathname === '\/api\/auth\/language'/);
  assert.match(source, /request\.method !== [\"']PATCH[\"']/);
});

test("language preference writes are behind the global browser-origin guard", () => {
  assert.match(source, /if\(isMutatingMethod\(request\.method\) && !securityOriginAllowed\(request,env\)\)/);
  assert.match(source, /preferred_language: row\.preferred_language \|\| 'fr'/);
  assert.match(source, /getPreferredLanguage\(env, row\.id\)/);
  const sessionQuery = source.slice(source.indexOf("async function getSessionUser("), source.indexOf("// Verify tenant columns"));
  assert.doesNotMatch(sessionQuery, /u\.preferred_language/);
});

test("language update requires the authenticated session and only updates that user id", () => {
  const start = source.indexOf("async function updateLanguagePreference(");
  const end = source.indexOf("\n}\n", start);
  assert.ok(start >= 0 && end > start);
  const handler = source.slice(start, end);
  assert.match(handler, /resolveSession\(request, env\)/);
  assert.match(handler, /resolveSession = getSessionUser/);
  assert.match(handler, /WHERE id = \? AND status = 'active'/);
  assert.match(handler, /auth\.user\.id/);
  assert.doesNotMatch(handler, /organization_id|x-organization-id/);
});
