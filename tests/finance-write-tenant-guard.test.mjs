import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

function extract(name, next) {
  const start = source.indexOf(`async function ${name}(`);
  assert.notEqual(start, -1, `missing ${name}`);
  const end = source.indexOf(next, start);
  assert.notEqual(end, -1, `missing boundary after ${name}`);
  return source.slice(start, end);
}

test("unscoped finance write guard fails closed with HTTP 503", () => {
  assert.match(source, /function financeTenantWriteUnavailable\(\)[\s\S]*?write_enabled:false[\s\S]*?},503\)/);
});

test("ledger entry creation is blocked before parsing input or writing D1", () => {
  const fn = extract("financeEntryCreate", "async function financeProblemCreate");
  assert.match(fn, /financeTenantWriteUnavailable\(\)/);
  assert.doesNotMatch(fn, /readJson|\.run\s*\(|\.batch\s*\(/);
});

test("finance case creation is blocked before parsing input or writing D1", () => {
  const fn = extract("financeProblemCreate", "async function financeProblemResolve");
  assert.match(fn, /financeTenantWriteUnavailable\(\)/);
  assert.doesNotMatch(fn, /readJson|\.run\s*\(|\.batch\s*\(/);
});

test("finance case resolution and approval are blocked before reading or writing D1", () => {
  const fn = extract("financeProblemResolve", "async function handleFinanceWorkspace");
  assert.match(fn, /financeTenantWriteUnavailable\(\)/);
  assert.doesNotMatch(fn, /readJson|\.first\s*\(|\.run\s*\(|\.batch\s*\(/);
});

test("all Finance POST routes remain routed through the guarded handlers", () => {
  const router = extract("handleFinanceWorkspace", "/* ==================== FIN — COMPTABILITÉ MULTI-ESPACE");
  assert.match(router, /\/api\/finance\/entry.*financeEntryCreate/);
  assert.match(router, /\/api\/finance\/problem\/resolve.*financeProblemResolve/);
  assert.match(router, /\/api\/finance\/problem.*financeProblemCreate/);
});

test("legacy Finance forecast POST is blocked before operational schema setup and D1 writes", () => {
  const router = source.slice(source.indexOf("async function handleV139("), source.indexOf("// ================================================================\\n// PROCHÉLIA V14"));
  assert.match(router, /url\\.pathname===['"]\\/api\\/finance\\/forecast['"] && request\\.method===['"]POST['"]/);
  assert.match(router, /financeAuth\\(request,env\\)[\\s\\S]*?financeTenantWriteUnavailable\\(\\)/);
  assert.doesNotMatch(router.slice(0, router.indexOf("const operationalPaths")), /ensureOperationalSchema|financeForecast\\(/);
});
