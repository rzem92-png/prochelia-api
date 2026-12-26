import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("authenticated language preference is independent and limited to supported locales", () => {
  assert.match(source, /const SUPPORTED_ACCOUNT_LANGUAGES = new Set\(\['fr', 'en', 'ar'\]\)/);
  assert.match(source, /async function updateLanguagePreference\(request, env\)/);
  assert.match(source, /UPDATE users SET preferred_language = \?, updated_at = CURRENT_TIMESTAMP WHERE id = \? AND status = 'active'/);
  assert.match(source, /url\.pathname === '\/api\/auth\/language'/);
  assert.match(source, /request\.method !== 'PATCH'/);
});

test("language preference writes are behind the global browser-origin guard", () => {
  assert.match(source, /if\(isMutatingMethod\(request\.method\) && !securityOriginAllowed\(request,env\)\)/);
  assert.match(source, /preferred_language: row\.preferred_language \|\| 'fr'/);
  assert.match(source, /u\.preferred_language/);
});

test("language update requires the authenticated session and only updates that user id", () => {
  const start = source.indexOf("async function updateLanguagePreference(");
  const end = source.indexOf("\n}\n", start);
  assert.ok(start >= 0 && end > start);
  const handler = source.slice(start, end);
  assert.match(handler, /getSessionUser\(request, env\)/);
  assert.match(handler, /WHERE id = \? AND status = 'active'/);
  assert.match(handler, /auth\.user\.id/);
  assert.doesNotMatch(handler, /organization_id|x-organization-id/);
});
