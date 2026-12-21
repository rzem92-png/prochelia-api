import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

function bodyOf(name, nextName) {
  const start = source.indexOf(`async function ${name}(`);
  const end = source.indexOf(`async function ${nextName}(`, start + 1);
  assert.ok(start >= 0, `missing function ${name}`);
  assert.ok(end > start, `missing boundary after ${name}`);
  return source.slice(start, end);
}

test("strategic dispatcher never creates schema before selecting an authenticated handler", () => {
  const dispatcher = bodyOf("handleStrategic", "ensureOperationalSchema");
  assert.doesNotMatch(dispatcher, /ensureStrategicSchema\s*\(/);
  for (const route of [
    "'/api/strategic/promotions/recommend'",
    "'/api/strategic/promotions'",
    "'/api/strategic/promotions/activate'",
    "'/api/strategic/dashboard'"
  ]) assert.ok(dispatcher.includes(route), "missing strategic route " + route);
});

test("every strategic route handler authenticates before schema creation", () => {
  const handlers = [
    ["recommendPromotions", "createPromotion"],
    ["createPromotion", "promotionList"],
    ["promotionList", "activatePromotion"],
    ["activatePromotion", "strategicDashboard"],
    ["strategicDashboard", "handleStrategic"]
  ];
  for (const [name, next] of handlers) {
    const body = bodyOf(name, next);
    const auth = body.indexOf("requireAuthRole(");
    const schema = body.indexOf("ensureStrategicSchema(env)");
    assert.ok(auth >= 0, name + " must authenticate");
    assert.ok(schema > auth, name + " must create schema only after authorization");
  }
});

test("strategic mutations authenticate and enforce manager RBAC before global rate-limit D1 writes", () => {
  const wrapper = source.slice(source.lastIndexOf("handle = async function(request,env)"));
  const databaseGate = wrapper.indexOf("if (isMutatingMethod(preflightMethod) && !env?.DB)");
  const routeMap = wrapper.indexOf("const strategicMutationRoles = new Map([");
  const sessionLookup = wrapper.indexOf("await getSessionUser(request,env).catch(() => null)", routeMap);
  const rateLimiter = wrapper.indexOf("const rate=await productionRateLimit(request,env)");
  assert.ok(databaseGate >= 0 && routeMap > databaseGate, "database availability must be checked before strategic auth");
  assert.ok(sessionLookup > routeMap && rateLimiter > sessionLookup, "session and RBAC preflight must precede rate-limit writes");
  for (const route of [
    "['/api/strategic/promotions/recommend', 'gerante']",
    "['/api/strategic/promotions', 'gerante']",
    "['/api/strategic/promotions/activate', 'gerante']"
  ]) assert.ok(wrapper.includes(route), "missing manager preflight for " + route);
  assert.match(wrapper.slice(sessionLookup, rateLimiter), /UNAUTHENTICATED/);
  assert.match(wrapper.slice(sessionLookup, rateLimiter), /FORBIDDEN/);
});

test("strategic read-only routes are not added to the mutation preflight map", () => {
  const wrapper = source.slice(source.lastIndexOf("handle = async function(request,env)"));
  const mapStart = wrapper.indexOf("const strategicMutationRoles = new Map([");
  const mapEnd = wrapper.indexOf("]);", mapStart);
  const routeMap = wrapper.slice(mapStart, mapEnd);
  assert.doesNotMatch(routeMap, /strategic\/dashboard/);
  assert.doesNotMatch(routeMap, /method:\s*'GET'/);
});
