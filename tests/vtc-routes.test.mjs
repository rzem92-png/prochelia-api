import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { handleVtcRoute } from "../src/vtc-routes.js";

const path = "/api/vtc/overview";
const tenant = { id: "org-a", role: "OWNER" };
const tables = [
  "vtc_operator_compliance",
  "vtc_operator_vigilance_checks",
  "vtc_driver_profiles",
  "vtc_vehicles",
  "vtc_bookings"
];

function database({ availableTables = tables, counts = {}, compliance = null } = {}) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async all() {
              calls.push({ sql, values });
              return { results: availableTables.map((name) => ({ name })) };
            },
            async first() {
              calls.push({ sql, values });
              if (sql.includes("AS drivers_total")) return { ...counts };
              if (sql.includes("FROM vtc_operator_compliance")) return compliance;
              return null;
            }
          };
        }
      };
    }
  };
}

test("VTC overview rejects unsupported methods without touching D1", async () => {
  const DB = database();
  const response = await handleVtcRoute(new Request("https://example.test" + path, { method: "POST" }), { DB }, tenant);
  assert.equal(response.status, 405);
  assert.equal(DB.calls.length, 0);
});

test("VTC overview requires a trusted tenant context and a management membership role", async () => {
  const DB = database();
  const missing = await handleVtcRoute(new Request("https://example.test" + path), { DB }, null);
  assert.equal(missing.status, 403);
  const denied = await handleVtcRoute(new Request("https://example.test" + path), { DB }, { id: "org-a", role: "CLIENT" });
  assert.equal(denied.status, 403);
  assert.equal(DB.calls.length, 0);
});

test("VTC overview fails closed when the canonical VTC schema is incomplete", async () => {
  const DB = database({ availableTables: tables.slice(0, 3) });
  const response = await handleVtcRoute(new Request("https://example.test" + path), { DB }, tenant);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "VTC_SCHEMA_UNAVAILABLE");
  assert.equal(DB.calls.length, 1);
});

test("VTC overview scopes every aggregate to the trusted organization and returns no personal data", async () => {
  const DB = database({
    counts: {
      drivers_total: 4, drivers_pending: 1, drivers_approved: 2,
      vehicles_total: 3, vehicles_approved: 2,
      bookings_total: 8, bookings_active: 3,
      vigilance_pending: 1, vigilance_failed: 0
    },
    compliance: { revtc_status: "ACTIVE", revtc_valid: 1, insurance_valid: 1 }
  });
  const response = await handleVtcRoute(new Request("https://example.test" + path), { DB }, tenant);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.organization_id, "org-a");
  assert.equal(body.write_enabled, false);
  assert.deepEqual(body.summary.drivers, { total: 4, pending: 1, approved: 2 });
  assert.deepEqual(body.summary.vehicles, { total: 3, approved: 2 });
  assert.deepEqual(body.summary.bookings, { total: 8, active: 3 });
  assert.equal(body.summary.compliance.revtc_valid, true);
  assert.equal(body.summary.compliance.insurance_valid, true);
  assert.equal(JSON.stringify(body).includes("email"), false);
  const aggregate = DB.calls.find((call) => call.sql.includes("AS drivers_total"));
  assert.equal(aggregate.values.length, 9);
  assert.ok(aggregate.values.every((value) => value === "org-a"));
  const complianceCall = DB.calls.find((call) => call.sql.includes("FROM vtc_operator_compliance"));
  assert.deepEqual(complianceCall.values, ["org-a"]);
});

test("VTC overview returns a safe unconfigured compliance state", async () => {
  const DB = database();
  const response = await handleVtcRoute(new Request("https://example.test" + path), { DB }, tenant);
  const body = await response.json();
  assert.equal(body.summary.compliance.operator_record, "NOT_CONFIGURED");
  assert.equal(body.summary.compliance.revtc_status, "NOT_CONFIGURED");
  assert.equal(body.summary.compliance.revtc_valid, false);
  assert.equal(body.summary.compliance.insurance_valid, false);
});

test("VTC overview is wired behind authenticated membership-derived tenant resolution", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(source, /resolveTenantContext\(request,env,auth\)/);
  assert.match(source, /handleVtcRoute\(request,env,tenantContext\.tenant\)/);
  assert.match(source, /const vtcOverviewRoute = preflightPath === '\/api\/vtc\/overview'/);
});
