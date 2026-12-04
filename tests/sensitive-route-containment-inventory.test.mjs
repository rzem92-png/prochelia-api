import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

function extractMethodMap(name) {
  const declaration = new RegExp("const\\s+" + name + "\\s*=\\s*\\{([\\s\\S]*?)\\n\\s*\\};");
  const match = source.match(declaration);
  assert.ok(match, "missing pre-dispatch containment map: " + name);
  const entries = new Map();
  const entryPattern = /(["'])(\/api\/[^"']+)\1\s*:\s*\[([^\]]*)\]/g;
  let entry;
  while ((entry = entryPattern.exec(match[1])) !== null) {
    const methods = [...entry[3].matchAll(/["'](GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)["']/g)].map(item => item[1]);
    assert.ok(methods.length > 0, "route must declare at least one allowed method: " + entry[2]);
    assert.equal(entries.has(entry[2]), false, "duplicate containment entry: " + entry[2]);
    entries.set(entry[2], methods);
  }
  return entries;
}

const expectedSupport = {
  "/api/complaints": ["POST"],
  "/api/support/cases": ["GET", "POST"],
  "/api/support/cases/resolve": ["POST"],
  "/api/support/dashboard": ["GET"]
};

const expectedOperational = {
  "/api/cases": ["POST"],
  "/api/cases/approve": ["POST"],
  "/api/ops/dashboard": ["GET"],
  "/api/journal": ["GET"],
  "/api/ops/case/execute": ["POST"],
  "/api/ops/outbox/process": ["POST"],
  "/api/copilot/briefing": ["GET"],
  "/api/clients/score": ["POST"],
  "/api/loyalty/update": ["POST"],
  "/api/quality": ["POST"],
  "/api/capacity/dashboard": ["GET"],
  "/api/finance/forecast": ["POST"],
  "/api/system/audit": ["GET"],
  "/api/finance/dashboard": ["GET"],
  "/api/finance/export": ["GET"],
  "/api/finance/entry": ["POST"],
  "/api/finance/problem": ["POST"],
  "/api/finance/problem/resolve": ["POST"],
  "/api/finance/summary": ["GET"],
  "/api/pricing/quote": ["POST"],
  "/api/strategic/promotions/recommend": ["POST"],
  "/api/strategic/promotions": ["GET", "POST"],
  "/api/strategic/promotions/activate": ["POST"],
  "/api/strategic/dashboard": ["GET"],
  "/api/settings/phase": ["POST"],
  "/api/metiers/suggest": ["POST"],
  "/api/clients": ["GET"],
  "/api/intervenants": ["GET"],
  "/api/security/identity/approve": ["POST"],
  "/api/security/mission/prepare": ["POST"],
  "/api/security/status": ["GET"],
  "/api/copilot/next-actions": ["GET"],
  "/api/copilot/commercial/prospect": ["POST"],
  "/api/copilot/commercial/prospect-sheet": ["POST"],
  "/api/copilot/recruitment/candidate": ["POST"],
  "/api/copilot/growth-dashboard": ["GET"],
  "/api/jobs/process": ["POST"],
  "/api/system/final-audit": ["GET"],
  "/api/system/production-check": ["GET"],
  "/api/consolidated/info": ["GET"],
  "/api/core/schema": ["GET"],
  "/api/missions/schema": ["GET"],
  "/api/system/scale": ["GET"],
  "/api/system/backups": ["GET"],
  "/api/system/backup/run": ["POST"],
  "/api/security/identity/start": ["POST"],
  "/api/security/presence": ["POST"],
  "/api/security/code/verify": ["POST"],
  "/api/security/resend": ["POST"],
  "/api/security/client-code": ["GET"],
  "/api/copilot/commercial/playbook": ["POST"],
  "/api/copilot/recruitment/sheet": ["POST"],
  "/api/brand/clearance": ["POST"]
};

function assertRequiredRoutes(actual, expected, mapName) {
  for (const [path, methods] of Object.entries(expected)) {
    assert.deepEqual(actual.get(path), methods, mapName + " must keep " + path + " contained for " + methods.join(","));
  }
}

test("every inventoried support and complaint endpoint remains pre-dispatch contained", () => {
  const actual = extractMethodMap("blockedSupportMethods");
  assertRequiredRoutes(actual, expectedSupport, "support containment");
  assert.equal(actual.size, Object.keys(expectedSupport).length, "review unexpected support containment entries explicitly");
});

test("every inventoried private, financial, operational and privileged endpoint remains pre-dispatch contained", () => {
  const actual = extractMethodMap("blockedOperationalMethods");
  assertRequiredRoutes(actual, expectedOperational, "operational containment");
  assert.equal(actual.size, Object.keys(expectedOperational).length, "review unexpected operational containment entries explicitly");
});

test("containment is executed before origin checks, rate limiting and downstream route dispatch", () => {
  const wrapper = source.slice(source.indexOf("const __procheliaProductionSafetyHandle = handle"));
  const supportGuard = wrapper.indexOf("if(Object.hasOwn(blockedSupportMethods,supportContainmentPath))");
  const operationalGuard = wrapper.indexOf("if(Object.hasOwn(blockedOperationalMethods,supportContainmentPath))");
  const originGuard = wrapper.indexOf("securityOriginAllowed(request,env)");
  const rateLimit = wrapper.indexOf("productionRateLimit(request,env)");
  const downstream = wrapper.indexOf("return __procheliaProductionSafetyHandle(request,env)");
  assert.ok(supportGuard >= 0 && operationalGuard > supportGuard);
  assert.ok(originGuard > operationalGuard, "tenant hard-stops must precede origin processing");
  assert.ok(rateLimit > originGuard, "tenant hard-stops must precede rate limiting");
  assert.ok(downstream > rateLimit, "tenant hard-stops must precede downstream handlers");
});
