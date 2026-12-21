import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import worker from "../src/index.js";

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


function sessionFixture(role) {
  const calls = [];
  const DB = {
    prepare(sql) {
      const statement = {
        bind(...values) { calls.push({ sql, values, operation: "bind" }); return statement; },
        async first() {
          calls.push({ sql, operation: "first" });
          if (sql.includes("FROM sessions s")) {
            return {
              id: "fixture-user",
              role,
              email: "fixture@example.test",
              first_name: "Fixture",
              last_name: "User",
              phone: null,
              status: "active",
              created_at: "2026-01-01 00:00:00",
              updated_at: "2026-01-01 00:00:00",
              session_id: "fixture-session"
            };
          }
          return null;
        },
        async run() {
          calls.push({ sql, operation: "run" });
          return { success: true, meta: { changes: 1 } };
        }
      };
      return statement;
    }
  };
  return { env: { DB }, calls };
}

test("anonymous strategic mutation is rejected before any D1 query or rate-limit write", async () => {
  const fx = sessionFixture("client");
  const response = await worker.fetch(new Request("https://api.example.test/api/strategic/promotions/recommend", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ phase: "TEST" })
  }), fx.env);
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "UNAUTHENTICATED");
  assert.equal(fx.calls.length, 0, "anonymous caller must not reach D1 or rate limiter");
});

test("authenticated non-manager strategic mutation is rejected before rate-limit D1 writes", async () => {
  const fx = sessionFixture("client");
  const token = "fixture-session-token";
  const response = await worker.fetch(new Request("https://api.example.test/api/strategic/promotions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: "prochelia_session=" + token
    },
    body: JSON.stringify({ code: "TEST", name: "Test", type: "LOYALTY" })
  }), fx.env);
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "FORBIDDEN");
  assert.equal(fx.calls.filter(call => call.sql.includes("security_rate_limits")).length, 0);
  assert.equal(fx.calls.some(call => call.operation === "run"), false, "denied role must not cause D1 writes");
});


test("all strategic mutation routes reject authenticated non-managers before rate-limit writes", async () => {
  const routes = [
    ["/api/strategic/promotions/recommend", { phase: "TEST" }],
    ["/api/strategic/promotions", { code: "TEST", name: "Test", type: "LOYALTY" }],
    ["/api/strategic/promotions/activate", { promotion_id: "fixture-promotion" }]
  ];
  for (const [path, payload] of routes) {
    const fx = sessionFixture("client");
    const response = await worker.fetch(new Request("https://api.example.test" + path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: "prochelia_session=fixture-session-token"
      },
      body: JSON.stringify(payload)
    }), fx.env);
    assert.equal(response.status, 403, path);
    assert.equal((await response.json()).error, "FORBIDDEN", path);
    assert.equal(fx.calls.filter(call => call.sql.includes("security_rate_limits")).length, 0, path);
    assert.equal(fx.calls.some(call => call.operation === "run"), false, path + " must not write to D1");
  }
});
