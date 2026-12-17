import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { handleVtcRoute } from "../src/vtc-routes.js";
import worker from "../src/index.js";

const path = "/api/vtc/overview";
const tenant = { id: "org-a", role: "OWNER" };
const tables = [
  "vtc_operator_compliance",
  "vtc_operator_vigilance_checks",
  "vtc_driver_profiles",
  "vtc_vehicles",
  "vtc_bookings"
];

const overviewColumns = {
  vtc_operator_compliance: ["organization_id", "revtc_status", "revtc_valid_until", "professional_liability_expires_at"],
  vtc_operator_vigilance_checks: ["organization_id", "outcome"],
  vtc_driver_profiles: ["organization_id", "onboarding_status"],
  vtc_vehicles: ["organization_id", "status"],
  vtc_bookings: ["organization_id", "booking_status"]
};

function database({ availableTables = tables, missingColumn = null, counts = {}, compliance = null } = {}) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      const all = async (values = []) => {
        calls.push({ sql, values });
        const pragma = sql.match(/^PRAGMA table_info\((\w+)\)$/);
        if (pragma) {
          if (!availableTables.includes(pragma[1])) return { results: [] };
          const columns = overviewColumns[pragma[1]] || [];
          return { results: columns.filter((name) => !(missingColumn?.table === pragma[1] && missingColumn.column === name)).map((name) => ({ name })) };
        }
        if (sql.includes("sqlite_master")) return { results: availableTables.map((name) => ({ name })) };
        return { results: [] };
      };
      return {
        all: () => all(),
        bind(...values) {
          return {
            all: () => all(values),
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

test("VTC overview fails closed when a required VTC table is absent", async () => {
  const DB = database({ availableTables: tables.slice(0, 3) });
  const response = await handleVtcRoute(new Request("https://example.test" + path), { DB }, tenant);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "VTC_SCHEMA_UNAVAILABLE");
  assert.equal(DB.calls.filter((call) => call.sql.startsWith("PRAGMA table_info")).length, 5);
  assert.equal(DB.calls.some((call) => call.sql.includes("AS drivers_total")), false);
});

test("VTC overview fails closed when legacy table names hide missing required columns", async () => {
  const DB = database({ missingColumn: { table: "vtc_bookings", column: "booking_status" } });
  const response = await handleVtcRoute(new Request("https://example.test" + path), { DB }, tenant);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "VTC_SCHEMA_UNAVAILABLE");
  assert.equal(DB.calls.some((call) => call.sql.includes("AS drivers_total")), false);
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
  assert.match(source, /if \(preflightPath === '\/api\/vtc\/overview'\)/);
});


async function sessionHash(token) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  let binary = "";
  for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

function integratedDatabase({ memberships = [{ id: "org-a", slug: "org-a", name: "Org A", country_code: "FR", organization_status: "ACTIVE", role: "OWNER", membership_status: "ACTIVE" }] } = {}) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      const unboundAll = async () => {
        calls.push({ kind: "all", sql, values: [] });
        if (sql.includes("sqlite_master") && sql.includes("organizations")) {
          return { results: [
            { name: "organizations", sql: "CREATE TABLE organizations (slug TEXT NOT NULL, name TEXT NOT NULL, creation_key TEXT NOT NULL, status CHECK(status IN ('ACTIVE','SUSPENDED','ARCHIVED')))" },
            { name: "organization_memberships", sql: "CREATE TABLE organization_memberships (role CHECK(role IN ('OWNER','ADMIN','MANAGER','MEMBER','FINANCE','READ_ONLY','CLIENT','INTERVENANT','ENTREPRISE')), status CHECK(status IN ('ACTIVE','SUSPENDED','REVOKED')))" }
          ] };
        }
        const pragma = sql.match(/^PRAGMA table_info\((\w+)\)$/);
        if (pragma) return { results: (overviewColumns[pragma[1]] || []).map((name) => ({ name })) };
        if (sql.includes("sqlite_master") && sql.includes("vtc_operator_compliance")) {
          return { results: tables.map((name) => ({ name })) };
        }
        return { results: [] };
      };
      return {
        all: unboundAll,
        bind(...values) {
          return {
            async first() {
              calls.push({ kind: "first", sql, values });
              if (sql.includes("FROM sessions s")) {
                return {
                  id: "user-a", role: "gerante", email: "manager@example.invalid",
                  first_name: "Test", last_name: "Manager", phone: null,
                  status: "active", created_at: "2026-01-01", updated_at: "2026-01-01",
                  session_id: "session-a"
                };
              }
              if (sql.includes("AS drivers_total")) {
                return {
                  drivers_total: 1, drivers_pending: 0, drivers_approved: 1,
                  vehicles_total: 1, vehicles_approved: 1,
                  bookings_total: 2, bookings_active: 1,
                  vigilance_pending: 0, vigilance_failed: 0
                };
              }
              if (sql.includes("FROM vtc_operator_compliance")) return null;
              return null;
            },
            async all() {
              calls.push({ kind: "all", sql, values });
              if (sql.includes("organization_memberships m")) return { results: memberships };
              return { results: [] };
            }
          };
        }
      };
    }
  };
}

test("Worker VTC overview derives tenant from authenticated membership, not a forged organization header", async () => {
  const token = "vtc-overview-session-token";
  const DB = integratedDatabase();
  const response = await worker.fetch(new Request("https://example.test/api/vtc/overview", {
    headers: {
      cookie: "prochelia_session=" + token,
      "x-belybuz-organization-id": "org-a"
    }
  }), { DB });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.organization_id, "org-a");
  assert.equal(body.mode, "READ_ONLY_TENANT_OVERVIEW");
  const aggregate = DB.calls.find((call) => call.sql.includes("AS drivers_total"));
  assert.ok(aggregate);
  assert.ok(aggregate.values.every((value) => value === "org-a"));
});

test("Worker VTC overview rejects a tenant outside the authenticated user's memberships before VTC reads", async () => {
  const token = "vtc-overview-session-token";
  const DB = integratedDatabase();
  const response = await worker.fetch(new Request("https://example.test/api/vtc/overview", {
    headers: {
      cookie: "prochelia_session=" + token,
      "x-belybuz-organization-id": "org-b"
    }
  }), { DB });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "TENANT_ACCESS_DENIED");
  assert.equal(DB.calls.some((call) => call.sql.includes("AS drivers_total")), false);
});


test("VTC overview fails closed when a tenant-scoped D1 read fails", async () => {
  const calls = [];
  const DB = {
    prepare(sql) {
      const pragma = sql.match(/^PRAGMA table_info\((\w+)\)$/);
      if (pragma) {
        return {
          async all() {
            return { results: (overviewColumns[pragma[1]] || []).map((name) => ({ name })) };
          }
        };
      }
      if (sql.includes("sqlite_master")) {
        return {
          async all() {
            return { results: tables.map((name) => ({ name })) };
          }
        };
      }
      return {
        bind(...values) {
          return {
            async first() {
              calls.push({ sql, values });
              throw new Error("synthetic D1 failure containing private details");
            }
          };
        }
      };
    }
  };

  const response = await handleVtcRoute(
    new Request("https://example.test" + path),
    { DB },
    tenant
  );

  assert.equal(response.status, 503);
  const body = await response.json();
  assert.deepEqual(body, { ok: false, error: "VTC_OVERVIEW_UNAVAILABLE" });
  assert.equal(JSON.stringify(body).includes("private details"), false);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].values, Array(9).fill("org-a"));
});
