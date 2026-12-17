import test from "node:test";
import assert from "node:assert/strict";
import { handleHomeServicesRoute } from "../src/home-services-routes.js";

function context({ userId = "client-a", role = "CLIENT", authorized = true } = {}) {
  const calls = [];
  const DB = {
    calls,
    prepare(sql) {
      calls.push(sql);
      return { bind() { return { async first() { return null; }, async all() { return { results: [] }; } }; } };
    },
    async batch() { return []; }
  };
  return {
    DB,
    resolveSession: async () => ({ user: { id: userId } }),
    resolveTenant: async () => authorized
      ? { ok: true, tenant: { id: "org-a", role } }
      : { ok: false, response: new Response(JSON.stringify({ ok: false, error: "TENANT_ACCESS_DENIED" }), { status: 403 }) }
  };
}

test("HOSA service catalog is tenant-authenticated, advisory and explicitly excludes regulated scope", async () => {
  const h = context();
  const response = await handleHomeServicesRoute(
    new Request("https://example.test/api/home-services/catalog"),
    { DB: h.DB },
    h.resolveSession,
    h.resolveTenant
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.mode, "CATALOG_ONLY");
  assert.equal(body.execution_enabled, false);
  assert.equal(body.availability_confirmed, false);
  assert.equal(body.human_validation_required, true);
  assert.ok(body.services.length >= 15);
  assert.equal(new Set(body.services.map((item) => item.code)).size, body.services.length);
  assert.ok(body.services.every((item) => item.code && item.label && item.summary));
  assert.ok(body.services.some((item) => item.code === "GARDE_ENFANTS" && item.requires_human_review));
  assert.ok(body.services.some((item) => item.code === "AIDE_QUOTIDIENNE" && item.requires_qualification_check));
  assert.ok(body.exclusions.some((item) => item.includes("Actes médicaux")));
});

test("HOSA service catalog rejects unauthenticated and unauthorized tenants", async () => {
  const unauth = context();
  unauth.resolveSession = async () => null;
  const deniedSession = await handleHomeServicesRoute(
    new Request("https://example.test/api/home-services/catalog"),
    { DB: unauth.DB },
    unauth.resolveSession,
    unauth.resolveTenant
  );
  assert.equal(deniedSession.status, 401);

  const deniedTenant = context({ authorized: false });
  const denied = await handleHomeServicesRoute(
    new Request("https://example.test/api/home-services/catalog"),
    { DB: deniedTenant.DB },
    deniedTenant.resolveSession,
    deniedTenant.resolveTenant
  );
  assert.equal(denied.status, 403);
});

test("HOSA service catalog is GET-only", async () => {
  const h = context();
  const response = await handleHomeServicesRoute(
    new Request("https://example.test/api/home-services/catalog", { method: "POST" }),
    { DB: h.DB },
    h.resolveSession,
    h.resolveTenant
  );
  assert.equal(response.status, 405);
  assert.equal(h.DB.calls.length, 0);
});
