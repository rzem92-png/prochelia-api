import test from "node:test";
import assert from "node:assert/strict";
import { handleExperienceRoute } from "../src/experience-api.js";

const manager = { user: { id: "owner-1", role: "GERANTE", tenant_id: "tenant-a", tenant_role: "OWNER" } };
const client = { user: { id: "client-1", role: "CLIENT", tenant_id: "tenant-a", tenant_role: "MEMBER" } };
function dbMock({ failAudit = false } = {}) {
  const calls = [];
  return { calls, prepare(sql) {
    return { sql, values: [], bind(...values) { this.values = values; return this; },
      async run() { calls.push({ sql: this.sql, values: this.values }); return { success: true, meta: { changes: 1 } }; },
      async first() { calls.push({ sql: this.sql, values: this.values }); return null; },
      async all() { calls.push({ sql: this.sql, values: this.values }); return { success: true, results: [] }; }
    };
  }, async batch(statements) { if (failAudit) throw new Error("ATOMIC_AUDIT_BATCH_FAILURE"); return Promise.all(statements.map((statement) => statement.run())); }};
}
const req = (path, method = "GET", body) => new Request("https://example.test" + path, {
  method, headers: body ? { "content-type": "application/json" } : {},
  ...(body ? { body: JSON.stringify(body) } : {})
});

test("experience routes ignore unrelated paths", async () => {
  assert.equal(await handleExperienceRoute(req("/api/elsewhere"), { DB: dbMock() }, manager), null);
});
test("experience routes deny anonymous and non-manager users before database access", async () => {
  for (const auth of [null, client]) {
    const DB = dbMock();
    const response = await handleExperienceRoute(req("/api/experience/missions"), { DB }, auth);
    assert.equal(response.status, auth ? 403 : 401);
    assert.equal(DB.calls.length, 0);
  }
});
test("mission creation is tenant-scoped and persists only validated fields", async () => {
  const DB = dbMock();
  const response = await handleExperienceRoute(req("/api/experience/missions", "POST", {
    title: "Atelier collectif", objective: "Créer un atelier",
    successCriteria: ["Atelier réalisé"]
  }), { DB }, manager);
  const payload = await response.json();
  assert.equal(response.status, 201);
  assert.equal(payload.mission.tenantId, "tenant-a");
  assert.equal(payload.mission.ownerId, "owner-1");
  assert.equal(DB.calls.length, 2);
  assert.match(DB.calls[0].sql, /INSERT INTO experience_missions/);
  assert.equal(DB.calls[0].values[1], "tenant-a");
  assert.match(DB.calls[1].sql, /INSERT INTO supra_audit_events/);
});

test("mission creation fails closed with 503 when atomic audit batch is unavailable", async () => {
  const DB = dbMock({ failAudit: true });
  const response = await handleExperienceRoute(req("/api/experience/missions", "POST", {
    title: "Atelier collectif", objective: "Créer un atelier",
    successCriteria: ["Atelier réalisé"]
  }), { DB }, manager);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { ok: false, error: "ATOMIC_AUDIT_BATCH_FAILURE" });
  assert.equal(DB.calls.length, 0);
});

test("audit insert is conditional on the business statement changing a row", async () => {
  const DB = dbMock();
  const response = await handleExperienceRoute(req("/api/experience/missions", "POST", {
    title: "Atelier collectif", objective: "Créer un atelier",
    successCriteria: ["Atelier réalisé"]
  }), { DB }, manager);
  assert.equal(response.status, 201);
  const audit = DB.calls.find((call) => call.sql.includes("INSERT INTO supra_audit_events"));
  assert.ok(audit);
  assert.match(audit.sql, /SELECT[\s\S]*WHERE changes\(\) = 1/);
  assert.equal(audit.values.at(-1), 0);
});

test("mission list query is tenant-filtered", async () => {
  const DB = dbMock();
  const response = await handleExperienceRoute(req("/api/experience/missions"), { DB }, manager);
  assert.equal(response.status, 200);
  assert.match(DB.calls[0].sql, /WHERE tenant_id = \?/);
  assert.equal(DB.calls[0].values[0], "tenant-a");
});


function statefulDb({ mission = null, evidence = [], staleMissionUpdate = false, staleEvidenceReview = false } = {}) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        sql, values: [],
        bind(...values) { this.values = values; return this; },
        async run() {
          calls.push({ sql: this.sql, values: this.values });
          if (/UPDATE experience_missions/.test(this.sql)) {
            if (staleMissionUpdate) return { success: true, meta: { changes: 0 } };
            const [status, id, tenant, expected] = this.values;
            if (!mission || mission.id !== id || mission.tenant_id !== tenant || mission.status !== expected) return { success: true, meta: { changes: 0 } };
            mission.status = status;
            return { success: true, meta: { changes: 1 } };
          }
          if (/INSERT INTO experience_evidence/.test(this.sql)) {
            const [id, tenant_id, mission_id, submitted_by_user_id, kind, reference, visibility, review_status] = this.values;
            evidence.push({ id, tenant_id, mission_id, submitted_by_user_id, kind, reference, visibility, review_status });
            return { success: true, meta: { changes: 1 } };
          }
          if (/UPDATE experience_evidence/.test(this.sql)) {
            if (staleEvidenceReview) return { success: true, meta: { changes: 0 } };
            const [review_status, reviewed_by_user_id, id, mission_id, tenant_id] = this.values;
            const item = evidence.find((entry) => entry.id === id && entry.mission_id === mission_id && entry.tenant_id === tenant_id);
            if (!item) return { success: true, meta: { changes: 0 } };
            item.review_status = review_status; item.reviewed_by_user_id = reviewed_by_user_id;
            return { success: true, meta: { changes: 1 } };
          }
          if (/INSERT INTO supra_audit_events/.test(this.sql)) {
            const previous = calls.at(-2);
            return { success: true, meta: { changes: previous?.resultChanges === 1 ? 1 : 0 } };
          }
          return { success: true, meta: { changes: 1 } };
        },
        async first() {
          calls.push({ sql: this.sql, values: this.values });
          const [id, tenant] = this.values;
          return mission && mission.id === id && mission.tenant_id === tenant ? { ...mission } : null;
        },
        async all() {
          calls.push({ sql: this.sql, values: this.values });
          if (/FROM experience_evidence/.test(this.sql)) return { success: true, results: evidence.filter((entry) => entry.tenant_id === this.values[0] || (entry.tenant_id === this.values[1] && entry.mission_id === this.values[0])) };
          return { success: true, results: [] };
        }
      };
    }
  , async batch(statements) {
      const results = [];
      for (const statement of statements) {
        const result = await statement.run();
        const call = calls.at(-1);
        if (call) call.resultChanges = Number(result?.meta?.changes || 0);
        results.push(result);
      }
      return results;
    }};
}
const storedMission = (status = "in_progress") => ({
  id: "mission-1", tenant_id: "tenant-a", owner_user_id: "owner-1",
  title: "Atelier", objective: "Réaliser un atelier", status,
  success_criteria_json: JSON.stringify(["Atelier réalisé"]),
  created_at: "2026-12-30 10:00:00", updated_at: "2026-12-30 10:00:00"
});

test("mission transition is tenant-scoped and uses compare-and-set status", async () => {
  const DB = statefulDb({ mission: storedMission("open") });
  const response = await handleExperienceRoute(req("/api/experience/missions/mission-1", "PATCH", { status: "in_progress" }), { DB }, manager);
  assert.equal(response.status, 200);
  assert.equal(DB.calls.at(-2).values[3], "open");
  assert.match(DB.calls.at(-2).sql, /status = \?/);
  assert.match(DB.calls.at(-1).sql, /INSERT INTO supra_audit_events/);
});

test("stale mission transition returns conflict without overwriting newer state", async () => {
  const DB = statefulDb({ mission: storedMission("in_progress"), staleMissionUpdate: true });
  const response = await handleExperienceRoute(req("/api/experience/missions/mission-1", "PATCH", { status: "submitted" }), { DB }, manager);
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { ok: false, error: "MISSION_UPDATE_UNCONFIRMED" });
});

test("evidence submission is private by default and tenant-scoped", async () => {
  const DB = statefulDb({ mission: storedMission("in_progress") });
  const response = await handleExperienceRoute(req("/api/experience/missions/mission-1/evidence", "POST", {
    id: "proof-1", kind: "deliverable", reference: "ref:document-1"
  }), { DB }, manager);
  const payload = await response.json();
  assert.equal(response.status, 201);
  assert.equal(payload.evidence.visibility, "private");
  assert.equal(payload.evidence.reviewStatus, "pending");
  assert.equal(DB.calls.at(-2).values[1], "tenant-a");
});

test("evidence review requires the same tenant and records reviewer", async () => {
  const DB = statefulDb({
    mission: storedMission("submitted"),
    evidence: [{ id: "proof-1", tenant_id: "tenant-a", mission_id: "mission-1", submitted_by_user_id: "owner-1", kind: "deliverable", reference: "ref:doc", visibility: "private", review_status: "pending" }]
  });
  const response = await handleExperienceRoute(req("/api/experience/missions/mission-1/evidence/proof-1/review", "PATCH", { decision: "accepted" }), { DB }, manager);
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.evidence.reviewStatus, "accepted");
  assert.equal(DB.calls.at(-2).values[4], "tenant-a");
});

test("stale evidence review returns a conflict and does not claim a review", async () => {
  const DB = statefulDb({
    mission: storedMission("submitted"), staleEvidenceReview: true,
    evidence: [{ id: "proof-1", tenant_id: "tenant-a", mission_id: "mission-1", submitted_by_user_id: "owner-1", kind: "deliverable", reference: "ref:doc", visibility: "private", review_status: "pending" }]
  });
  const response = await handleExperienceRoute(req("/api/experience/missions/mission-1/evidence/proof-1/review", "PATCH", { decision: "accepted" }), { DB }, manager);
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { ok: false, error: "EVIDENCE_REVIEW_CONFLICT" });
  assert.equal(DB.calls.at(-1).sql.includes("INSERT INTO supra_audit_events"), true);
  assert.equal(DB.calls.at(-1).resultChanges, 0);
});

test("mission and evidence writes reject invalid JSON and oversized declared bodies", async () => {
  const DB = statefulDb({ mission: storedMission("in_progress") });
  const invalid = await handleExperienceRoute(new Request("https://example.test/api/experience/missions", { method: "POST", body: "{" }), { DB }, manager);
  assert.equal(invalid.status, 400);
  const large = await handleExperienceRoute(new Request("https://example.test/api/experience/missions", { method: "POST", headers: { "content-length": "12001" }, body: "{}" }), { DB }, manager);
  assert.equal(large.status, 413);
});

test("streamed request bodies are capped even without content-length", async () => {
  const DB = statefulDb();
  const body = " ".repeat(12001) + "{}";
  const response = await handleExperienceRoute(new Request("https://example.test/api/experience/missions", { method: "POST", body }), { DB }, manager);
  assert.equal(response.status, 413);
  assert.equal(DB.calls.length, 0);
});

test("evidence review uses pending-only compare-and-set", async () => {
  const DB = statefulDb({
    mission: storedMission("submitted"),
    evidence: [{ id: "proof-1", tenant_id: "tenant-a", mission_id: "mission-1", submitted_by_user_id: "owner-1", kind: "deliverable", reference: "ref:doc", visibility: "private", review_status: "pending" }]
  });
  const response = await handleExperienceRoute(req("/api/experience/missions/mission-1/evidence/proof-1/review", "PATCH", { decision: "accepted" }), { DB }, manager);
  assert.equal(response.status, 200);
  assert.match(DB.calls.at(-2).sql, /review_status = 'pending'/);
});
test("malformed and oversized resource identifiers are rejected before database access", async () => {
  const DB = statefulDb();
  const malformed = await handleExperienceRoute(req("/api/experience/missions/%E0%A4%A"), { DB }, manager);
  assert.equal(malformed.status, 400);
  const oversized = await handleExperienceRoute(req("/api/experience/missions/" + "x".repeat(129)), { DB }, manager);
  assert.equal(oversized.status, 400);
  assert.equal(DB.calls.length, 0);
});

test("corrupt stored success criteria do not crash mission reads", async () => {
  const DB = statefulDb({ mission: { ...storedMission("open"), success_criteria_json: "not-json" } });
  const response = await handleExperienceRoute(req("/api/experience/missions/mission-1"), { DB }, manager);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.deepEqual(payload.mission.successCriteria, []);
});
test("oversized evidence submission returns 413 and does not write", async () => {
  const DB = statefulDb({ mission: storedMission("in_progress") });
  const response = await handleExperienceRoute(new Request("https://example.test/api/experience/missions/mission-1/evidence", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reference: "x".repeat(13000) })
  }), { DB }, manager);
  assert.equal(response.status, 413);
  assert.equal(DB.calls.some(call => call.sql.startsWith("INSERT INTO experience_evidence")), false);
});

function traceUploadDb({ failBatch = false } = {}) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return { sql, values: [], bind(...values) { this.values = values; return this; },
        async first() {
          calls.push({ sql: this.sql, values: this.values });
          return { id: "mission-1", tenant_id: "tenant-a", owner_user_id: "owner-1",
            title: "Atelier", objective: "Réaliser", status: "in_progress",
            success_criteria_json: '["Atelier réalisé"]' };
        },
        async all() { calls.push({ sql: this.sql, values: this.values }); return { success: true, results: [] }; },
        async run() { calls.push({ sql: this.sql, values: this.values }); return { success: true, meta: { changes: 1 } }; }
      };
    },
    async batch(statements) {
      if (failBatch) throw new Error("D1_BATCH_FAILED");
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      return results;
    }
  };
}
const pdfBytes = new Uint8Array([0x25,0x50,0x44,0x46,0x2d,0x31,0x2e,0x37]);
const uploadRequest = (bytes = pdfBytes, contentType = "application/pdf") =>
  new Request("https://example.test/api/experience/missions/mission-1/evidence/upload", {
    method: "POST", headers: { "content-type": contentType, "x-evidence-kind": "deliverable" }, body: bytes
  });

test("TRACE upload is authenticated, tenant-scoped and persisted only as quarantined private evidence", async () => {
  const DB = traceUploadDb();
  let saved;
  const TRACE_EVIDENCE = { async put(...args) { saved = args; } };
  const response = await handleExperienceRoute(uploadRequest(), { DB, TRACE_EVIDENCE }, manager);
  const payload = await response.json();
  assert.equal(response.status, 201);
  assert.equal(payload.evidence.visibility, "private");
  assert.equal(payload.evidence.reviewStatus, "pending");
  assert.equal(payload.evidence.storageState, "quarantined");
  assert.match(payload.evidence.reference, /^quarantine\\/trace\\/tenant-a\\/mission-1\\//);
  assert.equal(saved[2].customMetadata.state, "quarantined");
  assert.ok(DB.calls.some((call) => call.sql.includes("INSERT INTO experience_evidence")));
  assert.ok(DB.calls.some((call) => call.sql.includes("INSERT INTO supra_audit_events")));
});

test("TRACE upload fails closed when the dedicated R2 binding is absent", async () => {
  const response = await handleExperienceRoute(uploadRequest(), { DB: traceUploadDb() }, manager);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { ok: false, error: "TRACE_STORAGE_UNAVAILABLE" });
});

test("TRACE upload rejects spoofed binary content before any R2 or D1 write", async () => {
  let writes = 0;
  const DB = traceUploadDb();
  const response = await handleExperienceRoute(uploadRequest(new Uint8Array([1,2,3])), {
    DB, TRACE_EVIDENCE: { async put() { writes++; } }
  }, manager);
  assert.equal(response.status, 400);
  assert.equal(writes, 0);
  assert.equal(DB.calls.some((call) => call.sql.includes("INSERT INTO experience_evidence")), false);
});

test("TRACE upload removes quarantined object when atomic D1 metadata and audit commit fails", async () => {
  const deleted = [];
  const response = await handleExperienceRoute(uploadRequest(), {
    DB: traceUploadDb({ failBatch: true }),
    TRACE_EVIDENCE: { async put() {}, async delete(key) { deleted.push(key); } }
  }, manager);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { ok: false, error: "TRACE_METADATA_COMMIT_UNCONFIRMED" });
  assert.equal(deleted.length, 1);
});
