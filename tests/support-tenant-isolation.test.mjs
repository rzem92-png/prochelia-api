import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import worker from "../src/index.js";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

function fixture(organizations = ["org-a"], supportCases = [{ id: "case-a", tenant_id: "org-a", status: "OPEN", category: "GENERAL", severity: "LOW", description: "A private case" }, { id: "case-b", tenant_id: "org-b", status: "OPEN", category: "GENERAL", severity: "LOW", description: "B private case" }]) {
  const calls = [];
  let failOn = null;
  const DB = {
    prepare(sql) {
      const q = { sql, values: [], bind(...values) { this.values = values; return this; } };
      q.first = async () => {
        calls.push({ sql, values: q.values, op: "first" });
        if (sql.includes("FROM sessions s")) return {
          id: "manager-1", role: "gerante", email: "manager@example.test",
          first_name: "Manager", last_name: "Test", status: "active",
          created_at: "2026-01-01", updated_at: "2026-01-01", session_id: "session-1"
        };
        if (sql.includes("FROM support_cases WHERE id=? AND tenant_id=?")) {
          return supportCases.find(row => row.id === q.values[0] && row.tenant_id === q.values[1]) || null;
        }
        return null;
      };
      q.all = async () => {
        calls.push({ sql, values: q.values, op: "all" });
        if (sql.includes("FROM organization_memberships m")) {
          const selected = q.values.length > 1 ? organizations.filter(id => id === q.values[1]) : organizations;
          return { results: selected.map(organization_id => ({
            organization_id, organization_status: "active", display_name: "Organization " + organization_id,
            membership_role: "OWNER", membership_status: "active"
          })) };
        }
        if (sql === "PRAGMA table_info(support_cases)") {
          return { results: ["id","tenant_id","source_role","requester_id","company_id","mission_id","complaint_id","category","severity","status","description","proposed_resolution","resolution","requires_manager","created_at","resolved_at"].map(name => ({ name })) };
        }
        if (sql === "PRAGMA table_info(copilot_resolution_rules)") {
          return { results: ["id","scenario_key","category","severity","auto_allowed","manager_approval_required","steps_json"].map(name => ({ name })) };
        }
        if (sql === "PRAGMA table_info(support_case_events)") {
          return { results: ["id","case_id","tenant_id","actor_role","actor_id","event_type","details_json","created_at"].map(name => ({ name })) };
        }
        if (sql.startsWith("PRAGMA table_info(")) {
          return { results: ["id", "tenant_id", "case_id", "status", "severity"].map(name => ({ name })) };
        }
        if (sql.includes("FROM support_cases")) return { results: supportCases.filter(row => q.values.includes(row.tenant_id)) };
        return { results: [] };
      };
      q.run = async () => {
        if (failOn && sql.includes(failOn)) throw new Error("FORCED_AUDIT_WRITE_FAILURE");
        calls.push({ sql, values: q.values, op: "run" });
        if (sql.startsWith("UPDATE support_cases SET status='RESOLVED'")) {
          const [resolution, resolvedAt, id, tenantId, expectedStatus] = q.values;
          const row = supportCases.find(item => item.id === id && item.tenant_id === tenantId);
          if (!row || row.status !== expectedStatus) return { success: true, meta: { changes: 0 } };
          row.status = "RESOLVED";
          row.resolution = resolution;
          row.resolved_at = resolvedAt;
          return { success: true, meta: { changes: 1 } };
        }
        if (sql.includes("INSERT INTO support_case_events")) {
          const [, caseId, tenantId, , , , , , , resolvedAt] = q.values;
          const row = supportCases.find(item => item.id === caseId && item.tenant_id === tenantId);
          if (!row || row.status !== "RESOLVED" || row.resolved_at !== resolvedAt) {
            calls[calls.length - 1].changes = 0;
            return { success: true, meta: { changes: 0 } };
          }
          calls[calls.length - 1].changes = 1;
          return { success: true, meta: { changes: 1 } };
        }
        if (sql.includes("INSERT INTO activity_journal")) {
          const [, , , , , , , , tenantId, id, , resolvedAt] = q.values;
          const row = supportCases.find(item => item.id === id && item.tenant_id === tenantId);
          if (!row || row.status !== "RESOLVED" || row.resolved_at !== resolvedAt) {
            calls[calls.length - 1].changes = 0;
            return { success: true, meta: { changes: 0 } };
          }
          calls[calls.length - 1].changes = 1;
          return { success: true, meta: { changes: 1 } };
        }
        return { success: true, meta: { changes: 1 } };
      };
      return q;
    },
    async batch(statements) {
      const snapshot = supportCases.map(row => ({ ...row }));
      const start = calls.length;
      const results = [];
      try {
        for (const statement of statements) results.push(await statement.run());
        return results;
      } catch (error) {
        supportCases.splice(0, supportCases.length, ...snapshot);
        calls.splice(start);
        throw error;
      }
    }
  };
  return { env: { DB, SUPPORT_WORKSPACE_ENABLED: "true" }, calls, setFailOn(value) { failOn = value; } };
}

const request = path => new Request("https://api.example.test" + path, {
  headers: { cookie: "prochelia_session=valid-session-token" }
});

test("support case listing is scoped to the selected active organization", async () => {
  const fx = fixture(["org-a"]);
  const response = await worker.fetch(request("/api/support/cases"), fx.env);
  assert.equal(response.status, 200);
  const query = fx.calls.find(x => x.sql.includes("FROM support_cases"));
  assert.ok(query);
  assert.match(query.sql, /WHERE tenant_id=\?/);
  assert.deepEqual(query.values, ["org-a"]);
  assert.equal(fx.calls.some(x => x.op === "run"), false, "support list must not write or initialize schema");
});

test("support dashboard aggregates and recent cases are both tenant scoped", async () => {
  const fx = fixture(["org-a"]);
  const response = await worker.fetch(request("/api/support/dashboard"), fx.env);
  assert.equal(response.status, 200);
  const queries = fx.calls.filter(x => x.sql.includes("FROM support_cases"));
  assert.equal(queries.length, 2);
  for (const query of queries) {
    assert.match(query.sql, /WHERE tenant_id=\?/);
    assert.deepEqual(query.values, ["org-a"]);
  }
  assert.equal(fx.calls.some(x => x.op === "run"), false, "support dashboard must remain read-only");
});

test("support access requires an unambiguous active organization membership", async () => {
  const fx = fixture(["org-a", "org-b"]);
  const response = await worker.fetch(request("/api/support/cases"), fx.env);
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "ORGANIZATION_SELECTION_REQUIRED");
  assert.equal(fx.calls.some(x => x.sql.includes("FROM support_cases")), false);
});

test("support schema without tenant columns is fail-closed", async () => {
  const fx = fixture(["org-a"]);
  const original = fx.env.DB.prepare;
  fx.env.DB.prepare = function(sql) {
    const q = original.call(this, sql);
    if (sql === "PRAGMA table_info(support_cases)" || sql === "PRAGMA table_info(support_case_events)") {
      q.all = async () => ({ results: [{ name: "id" }, { name: "case_id" }] });
    }
    return q;
  };
  const response = await worker.fetch(request("/api/support/cases"), fx.env);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "SUPPORT_TENANT_SCHEMA_NOT_READY");
  assert.equal(fx.calls.some(x => x.sql.includes("FROM support_cases")), false);
});

test("support create, event, resolve and auto-resolution writes carry tenant predicates", () => {
  assert.match(source, /INSERT INTO support_cases\(id,tenant_id,/);
  assert.match(source, /INSERT INTO support_case_events\(id,case_id,tenant_id,/);
  assert.match(source, /SELECT id,status,requires_manager FROM support_cases WHERE id=\? AND tenant_id=\?/);
  assert.match(source, /WHERE id=\? AND tenant_id=\?/);
  assert.match(source, /WHERE tenant_id=\? AND status=\?/);
  assert.match(source, /'SUPPORT_CASE_CREATE',[^;]+,tenantId\)/);
  assert.match(source, /INSERT INTO activity_journal\(id,actor_type,actor_id,action,entity_type,entity_id,result,metadata_json,tenant_id\)/);
  assert.match(source, /env\.DB\.batch\(statements\)/);
  assert.match(source, /const fields='id,category,severity,status,description,created_at,resolved_at,requires_manager'/);
  assert.doesNotMatch(source, /SELECT \* FROM support_cases/);
  assert.match(source, /const verified=false/);
  assert.doesNotMatch(source, /context\?\.execution_verified/);
});


test("authenticated organization selector returns only active management memberships", async () => {
  const fx = fixture(["org-a", "org-b"]);
  const response = await worker.fetch(request("/api/organizations/mine"), fx.env);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.deepEqual(payload.organizations.map(x => x.id), ["org-a", "org-b"]);
  assert.ok(payload.organizations.every(x => x.role === "OWNER"));
  const query = fx.calls.find(x => x.sql.includes("FROM organization_memberships m"));
  assert.ok(query);
  assert.deepEqual(query.values, ["manager-1"]);
  assert.match(query.sql, /m\.status='active'/);
  assert.match(query.sql, /o\.status='active'/);
  assert.match(query.sql, /m\.role IN \('OWNER','MANAGER','FINANCE'\)/);
});

test("organization selector never returns memberships for an unauthenticated request", async () => {
  const fx = fixture(["org-a"]);
  const original = fx.env.DB.prepare;
  fx.env.DB.prepare = function(sql) {
    const q = original.call(this, sql);
    if (sql.includes("FROM sessions s")) q.first = async () => null;
    return q;
  };
  const response = await worker.fetch(new Request("https://api.example.test/api/organizations/mine"), fx.env);
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "UNAUTHENTICATED");
  assert.equal(fx.calls.some(x => x.sql.includes("FROM organization_memberships m")), false);
});


test("support read handlers never invoke the schema initializer", () => {
  for (const name of ["supportList", "supportDashboard", "supportResolve", "supportCreate"]) {
    const start = source.indexOf("async function " + name + "(");
    assert.ok(start >= 0, "missing " + name);
    const next = source.indexOf("\nasync function ", start + 1);
    const body = source.slice(start, next < 0 ? undefined : next);
    assert.doesNotMatch(body, /ensureProcheliaMasterComplementSchema/);
  }
  assert.match(source, /PRAGMA table_info\(copilot_resolution_rules\)/);
  assert.match(source, /SUPPORT_RULES_SCHEMA_NOT_READY/);
});


test("support case creation stays tenant-scoped and does not initialize schema or seed rules", async () => {
  const fx = fixture(["org-a"]);
  const response = await worker.fetch(new Request("https://api.example.test/api/support/cases", {
    method: "POST",
    headers: {
      cookie: "prochelia_session=valid-session-token",
      "content-type": "application/json"
    },
    body: JSON.stringify({ category: "GENERAL", severity: "LOW", description: "Test request" })
  }), fx.env);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.automatic_resolution, false);
  assert.equal(payload.manager_approval_required, true);
  const insert = fx.calls.find(x => x.sql.includes("INSERT INTO support_cases"));
  assert.ok(insert);
  assert.equal(insert.values[1], "org-a");
  assert.equal(fx.calls.some(x => /CREATE TABLE IF NOT EXISTS (support_cases|support_case_events|copilot_resolution_rules|brand_identity|interface_profiles|brand_assets|brand_clearance_log)/i.test(x.sql)), false);
  assert.equal(fx.calls.some(x => /INSERT OR IGNORE INTO (copilot_resolution_rules|brand_identity|interface_profiles)/i.test(x.sql)), false);
});


test("support routes honor an explicitly selected organization membership", async () => {
  const fx = fixture(["org-a", "org-b"]);
  const response = await worker.fetch(new Request("https://api.example.test/api/support/cases", {
    headers: {
      cookie: "prochelia_session=valid-session-token",
      "x-organization-id": "org-b"
    }
  }), fx.env);
  assert.equal(response.status, 200);
  const query = fx.calls.find(x => x.sql.includes("FROM support_cases"));
  assert.ok(query);
  assert.deepEqual(query.values, ["org-b"]);
});

test("support routes deny an organization not belonging to the authenticated user", async () => {
  const fx = fixture(["org-a", "org-b"]);
  const response = await worker.fetch(new Request("https://api.example.test/api/support/cases", {
    headers: {
      cookie: "prochelia_session=valid-session-token",
      "x-organization-id": "org-c"
    }
  }), fx.env);
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "ORGANIZATION_ACCESS_DENIED");
  assert.equal(fx.calls.some(x => x.sql.includes("FROM support_cases")), false);
});


test("support creation rejects invalid severity, category, oversized description and malformed references", async () => {
  const invalidBodies = [
    { category: "GENERAL", severity: "URGENT" },
    { category: "!!", severity: "LOW" },
    { category: "GENERAL", severity: "LOW", description: "x".repeat(4001) },
    { category: "GENERAL", severity: "LOW", mission_id: 42 }
  ];
  for (const body of invalidBodies) {
    const fx = fixture(["org-a"]);
    const response = await worker.fetch(new Request("https://api.example.test/api/support/cases", {
      method: "POST",
      headers: {
        cookie: "prochelia_session=valid-session-token",
        "content-type": "application/json"
      },
      body: JSON.stringify(body)
    }), fx.env);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, "SUPPORT_PAYLOAD_INVALID");
    assert.equal(fx.calls.some(x => x.sql.includes("INSERT INTO support_cases")), false);
  }
});


test("support workspace stays disabled unless the deployment flag is explicitly enabled", async () => {
  const fx = fixture(["org-a"]);
  fx.env.SUPPORT_WORKSPACE_ENABLED = "false";
  const response = await worker.fetch(request("/api/support/cases"), fx.env);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "SUPPORT_WORKSPACE_NOT_ENABLED");
  assert.equal(fx.calls.some(x => x.sql.includes("FROM support_cases")), false);
});


test("a proposed automatic action remains open and requires manager approval without independent proof", async () => {
  const fx = fixture(["org-a"]);
  const original = fx.env.DB.prepare;
  fx.env.DB.prepare = function(sql) {
    const q = original.call(this, sql);
    if (sql.includes("FROM copilot_resolution_rules")) {
      q.first = async () => ({
        scenario_key: "DELAY_LIGHT",
        auto_allowed: 1,
        manager_approval_required: 0,
        steps_json: JSON.stringify(["verify_context", "notify"])
      });
    }
    return q;
  };
  const response = await worker.fetch(new Request("https://api.example.test/api/support/cases", {
    method: "POST",
    headers: {
      cookie: "prochelia_session=valid-session-token",
      "content-type": "application/json"
    },
    body: JSON.stringify({ category: "DELAY", severity: "LOW", description: "Test delay" })
  }), fx.env);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.automatic_resolution, false);
  assert.equal(payload.manager_approval_required, true);
  assert.equal(payload.auto_result.status, "WAITING_ACTION");
  assert.equal(payload.auto_result.closed, false);
  const update = fx.calls.find(x => x.sql.includes("UPDATE support_cases SET status='WAITING_ACTION'"));
  assert.ok(update);
  assert.equal(update.values[2], "org-a");
});


test("organization selector reports support as disabled when the deployment flag is absent", async () => {
  const fx = fixture(["org-a"]);
  delete fx.env.SUPPORT_WORKSPACE_ENABLED;
  const response = await worker.fetch(new Request("https://api.example.test/api/organizations/mine", {
    headers: { cookie: "prochelia_session=valid-session-token" }
  }), fx.env);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.support_enabled, false);
});


test("organization selector advertises support only when both deployment flags are present", async () => {
  const fx = fixture(["org-a"]);
  const response = await worker.fetch(new Request("https://api.example.test/api/organizations/mine", {
    headers: {
      cookie: "prochelia_session=valid-session-token",
      "x-belybuz-support-enabled": "true"
    }
  }), fx.env);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).support_enabled, true);
});


test("selected organization B receives only B support cases when A and B records coexist", async () => {
  const fx = fixture(["org-a", "org-b"]);
  const response = await worker.fetch(new Request("https://api.example.test/api/support/cases", {
    headers: {
      cookie: "prochelia_session=valid-session-token",
      "x-organization-id": "org-b"
    }
  }), fx.env);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.deepEqual(payload.cases.map(item => item.id), ["case-b"]);
  assert.equal(payload.cases.some(item => item.id === "case-a"), false);
  const query = fx.calls.find(x => x.sql.includes("FROM support_cases"));
  assert.deepEqual(query.values, ["org-b"]);
});


function resolveRequest(caseId, organizationId = "org-a") {
  return new Request("https://api.example.test/api/support/cases/resolve", {
    method: "POST",
    headers: {
      cookie: "prochelia_session=valid-session-token",
      "x-organization-id": organizationId,
      "content-type": "application/json"
    },
    body: JSON.stringify({ case_id: caseId, resolution: "Contrôle manuel effectué et décision motivée." })
  });
}

test("manager resolution uses tenant-scoped compare-and-set and records one audit event", async () => {
  const cases = [{ id: "case-a", tenant_id: "org-a", status: "OPEN", category: "GENERAL", severity: "LOW" }];
  const fx = fixture(["org-a"], cases);
  const response = await worker.fetch(resolveRequest("case-a"), fx.env);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, "RESOLVED");
  const update = fx.calls.find(x => x.sql.startsWith("UPDATE support_cases SET status='RESOLVED'"));
  assert.ok(update);
  assert.match(update.sql, /WHERE id=\? AND tenant_id=\? AND status=\?/);
  assert.deepEqual(update.values.slice(2), ["case-a", "org-a", "OPEN"]);
  assert.equal(cases[0].status, "RESOLVED");
  const event = fx.calls.find(x => x.sql.includes("INSERT INTO support_case_events"));
  assert.ok(event);
  assert.equal(event.values[2], "org-a");
});

test("manager cannot resolve a case belonging to another organization", async () => {
  const cases = [{ id: "case-b", tenant_id: "org-b", status: "OPEN", category: "GENERAL", severity: "LOW" }];
  const fx = fixture(["org-a"], cases);
  const response = await worker.fetch(resolveRequest("case-b", "org-a"), fx.env);
  assert.equal(response.status, 404);
  assert.equal((await response.json()).error, "CASE_NOT_FOUND");
  assert.equal(fx.calls.some(x => x.sql.startsWith("UPDATE support_cases SET status='RESOLVED'")), false);
  assert.equal(cases[0].status, "OPEN");
});

test("already resolved support cases are idempotent and do not duplicate audit events", async () => {
  const cases = [{ id: "case-a", tenant_id: "org-a", status: "RESOLVED", category: "GENERAL", severity: "LOW" }];
  const fx = fixture(["org-a"], cases);
  const response = await worker.fetch(resolveRequest("case-a"), fx.env);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).already, true);
  assert.equal(fx.calls.some(x => x.sql.startsWith("UPDATE support_cases SET status='RESOLVED'")), false);
  assert.equal(fx.calls.some(x => x.sql.includes("INSERT INTO support_case_events")), false);
});

test("manager resolution refuses an in-flight case instead of overwriting its state", async () => {
  const cases = [{ id: "case-a", tenant_id: "org-a", status: "PROCESSING", category: "GENERAL", severity: "LOW" }];
  const fx = fixture(["org-a"], cases);
  const response = await worker.fetch(resolveRequest("case-a"), fx.env);
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "CASE_STATE_NOT_RESOLVABLE");
  assert.equal(fx.calls.some(x => x.sql.startsWith("UPDATE support_cases SET status='RESOLVED'")), false);
  assert.equal(cases[0].status, "PROCESSING");
});

test("concurrent state change prevents stale manager resolution", async () => {
  const cases = [{ id: "case-a", tenant_id: "org-a", status: "OPEN", category: "GENERAL", severity: "LOW" }];
  const fx = fixture(["org-a"], cases);
  const originalPrepare = fx.env.DB.prepare.bind(fx.env.DB);
  fx.env.DB.prepare = function(sql) {
    const q = originalPrepare(sql);
    if (sql.startsWith("UPDATE support_cases SET status='RESOLVED'")) {
      q.run = async () => {
        fx.calls.push({ sql, values: q.values, op: "run" });
        cases[0].status = "CLOSED";
        return { success: true, meta: { changes: 0 } };
      };
    }
    return q;
  };
  const response = await worker.fetch(resolveRequest("case-a"), fx.env);
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "CASE_STATE_CHANGED");
  assert.equal(cases[0].status, "CLOSED");
  assert.equal(fx.calls.some(x => x.sql.includes("INSERT INTO support_case_events") && x.changes === 1), false);
});


test("manager resolution batches CAS, support event and activity journal atomically", async () => {
  const cases = [{ id: "case-a", tenant_id: "org-a", status: "OPEN", category: "GENERAL", severity: "LOW" }];
  const fx = fixture(["org-a"], cases);
  const response = await worker.fetch(resolveRequest("case-a"), fx.env);
  assert.equal(response.status, 200);
  assert.equal(cases[0].status, "RESOLVED");
  const event = fx.calls.find(x => x.sql.includes("INSERT INTO support_case_events"));
  const journal = fx.calls.find(x => x.sql.includes("INSERT INTO activity_journal"));
  assert.ok(event);
  assert.ok(journal);
  assert.match(event.sql, /INSERT INTO support_case_events[\s\S]*SELECT[\s\S]*WHERE EXISTS/);
  assert.match(journal.sql, /INSERT INTO activity_journal[\s\S]*SELECT[\s\S]*WHERE EXISTS/);
});

test("failed event insertion rolls back the support resolution batch", async () => {
  const cases = [{ id: "case-a", tenant_id: "org-a", status: "OPEN", category: "GENERAL", severity: "LOW" }];
  const fx = fixture(["org-a"], cases);
  fx.setFailOn("INSERT INTO support_case_events");
  const response = await worker.fetch(resolveRequest("case-a"), fx.env);
  assert.equal(response.status, 503);
  assert.equal(cases[0].status, "OPEN");
});

test("failed activity journal insertion rolls back the support resolution batch", async () => {
  const cases = [{ id: "case-a", tenant_id: "org-a", status: "OPEN", category: "GENERAL", severity: "LOW" }];
  const fx = fixture(["org-a"], cases);
  fx.setFailOn("INSERT INTO activity_journal");
  const response = await worker.fetch(resolveRequest("case-a"), fx.env);
  assert.equal(response.status, 503);
  assert.equal(cases[0].status, "OPEN");
});
