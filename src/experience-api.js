import { createMission, transitionMission, attachMissionEvidence, reviewMissionEvidence } from "./experience-core.js";
import { storeTraceEvidenceQuarantined } from "./experience-evidence-storage.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" }
});
const managerAllowed = (auth) => auth?.user &&
  String(auth.user.role || "").toUpperCase() === "GERANTE" &&
  ["OWNER", "ADMIN", "MANAGER"].includes(String(auth.user.tenant_role || "").toUpperCase()) &&
  typeof auth.user.tenant_id === "string" && auth.user.tenant_id.length > 0;
const readBinaryBody = async (request, maxBytes) => {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength && /^\d+$/.test(declaredLength) && Number(declaredLength) > maxBytes) return { error: "REQUEST_TOO_LARGE" };
  if (!request.body) return { error: "INVALID_EVIDENCE_SIZE" };
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) { await reader.cancel(); return { error: "REQUEST_TOO_LARGE" }; }
      chunks.push(value);
    }
  } catch { return { error: "INVALID_EVIDENCE_SIZE" }; }
  finally { try { reader.releaseLock(); } catch {} }
  if (total < 1) return { error: "INVALID_EVIDENCE_SIZE" };
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return { bytes };
};
const readBody = async (request) => {
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(declaredLength) && declaredLength > 12000) return { error: "REQUEST_TOO_LARGE" };
  if (!request.body) return { error: "INVALID_JSON" };
  try {
    const reader = request.body.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 12000) { await reader.cancel(); return { error: "REQUEST_TOO_LARGE" }; }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const body = JSON.parse(new TextDecoder().decode(bytes));
    if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "INVALID_BODY" };
    return { body };
  } catch { return { error: "INVALID_JSON" }; }
};
const actorFor = (auth) => ({ tenantId: auth.user.tenant_id, userId: auth.user.id, role: ["OWNER", "ADMIN", "MANAGER"].includes(String(auth.user.tenant_role || "").toUpperCase()) ? "MANAGER" : "MEMBER" });

async function commitWithAudit(env, auth, statement, event) {
  if (typeof env?.DB?.batch !== "function") throw new Error("ATOMIC_AUDIT_BATCH_UNAVAILABLE");
  const tenantId = auth.user.tenant_id;
  const audit = env.DB.prepare(`INSERT INTO supra_audit_events
    (id, tenant_id, actor_user_id, actor_role, event_type, domain, action, risk, approval_required, execution_allowed)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, 0 WHERE changes() = 1`)
    .bind(crypto.randomUUID(), tenantId, auth.user.id, auth.user.role,
      event.type, "experience", event.action, event.risk || "LOW", event.approvalRequired ? 1 : 0);
  const results = await env.DB.batch([statement, audit]);
  if (!Array.isArray(results) || results.length !== 2 ||
      results.some((result) => result?.success !== true)) throw new Error("EXPERIENCE_AUDIT_COMMIT_UNCONFIRMED");
  // A compare-and-set miss is a normal concurrency conflict: no mutation occurred,
  // so the conditional audit INSERT must also affect zero rows.
  if (Number(results[0]?.meta?.changes || 0) === 0) return results[0];
  if (Number(results[0]?.meta?.changes || 0) !== 1 || Number(results[1]?.meta?.changes || 0) !== 1) {
    throw new Error("EXPERIENCE_AUDIT_COMMIT_UNCONFIRMED");
  }
  return results[0];
}

export async function handleExperienceRoute(request, env, auth) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (!["/api/experience/missions", "/api/experience/missions/"].some((p) => path === p) &&
      !/^\/api\/experience\/missions\/[^/]+(?:\/evidence(?:\/(?:upload|[^/]+\/review))?)?$/.test(path)) return null;
  if (!auth?.user) return json({ ok: false, error: "UNAUTHENTICATED" }, 401);
  if (!managerAllowed(auth)) return json({ ok: false, error: "FORBIDDEN" }, 403);
  if (!env?.DB?.prepare) return json({ ok: false, error: "DATABASE_UNAVAILABLE" }, 503);
  const tenantId = auth.user.tenant_id;
  const actor = actorFor(auth);

  if (path === "/api/experience/missions" || path === "/api/experience/missions/") {
    if (request.method === "GET") {
      const result = await env.DB.prepare("SELECT id, tenant_id, owner_user_id, title, objective, status, success_criteria_json, created_at, updated_at FROM experience_missions WHERE tenant_id = ? ORDER BY updated_at DESC LIMIT 100").bind(tenantId).all();
      if (result?.success === false) return json({ ok: false, error: "MISSION_READ_FAILED" }, 503);
      const evidenceResult = await env.DB.prepare("SELECT id, tenant_id, mission_id, submitted_by_user_id AS submittedBy, kind, reference, visibility, review_status AS reviewStatus, submitted_at AS submittedAt FROM experience_evidence WHERE tenant_id = ? ORDER BY submitted_at DESC LIMIT 500").bind(tenantId).all();
      if (evidenceResult?.success === false) return json({ ok: false, error: "EVIDENCE_READ_FAILED" }, 503);
      const byMission = new Map();
      for (const item of evidenceResult?.results || []) {
        const bucket = byMission.get(item.mission_id) || [];
        bucket.push(item);
        byMission.set(item.mission_id, bucket);
      }
      const missions = (result?.results || []).map((row) => ({
        ...row,
        successCriteria: (() => { try { const value = JSON.parse(row.success_criteria_json); return Array.isArray(value) ? value : []; } catch { return []; } })(),
        evidence: byMission.get(row.id) || []
      }));
      return json({ ok: true, missions });
    }
    if (request.method !== "POST") return json({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405);
    const parsed = await readBody(request);
    if (parsed.error) return json({ ok: false, error: parsed.error }, parsed.error === "REQUEST_TOO_LARGE" ? 413 : 400);
    try {
      const mission = createMission({ ...parsed.body, id: parsed.body.id || crypto.randomUUID(), tenantId, ownerId: auth.user.id });
      const result = await commitWithAudit(env, auth, env.DB.prepare("INSERT INTO experience_missions (id, tenant_id, owner_user_id, title, objective, status, success_criteria_json) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(
        mission.id, tenantId, auth.user.id, mission.title, mission.objective, mission.status, JSON.stringify(mission.successCriteria)
      ), { type: "MISSION_CREATED", action: "MISSION_CREATE" });
      if (result?.success !== true) return json({ ok: false, error: "MISSION_WRITE_UNCONFIRMED" }, 503);
      return json({ ok: true, mission }, 201);
    } catch (error) { return json({ ok: false, error: error.message || "INVALID_MISSION" }, /AUDIT|DATABASE|BATCH|UNCONFIRMED/.test(error.message || "") ? 503 : 400); }
  }

  const match = path.match(/^\/api\/experience\/missions\/([^/]+)(?:\/evidence(?:\/([^/]+)\/review|\/upload)?)?$/);
  let missionId;
  let evidenceId;
  try {
    missionId = decodeURIComponent(match[1]);
    evidenceId = match[2] ? decodeURIComponent(match[2]) : null;
  } catch { return json({ ok: false, error: "INVALID_RESOURCE_ID" }, 400); }
  if (!missionId || missionId.length > 128 || (evidenceId !== null && (!evidenceId || evidenceId.length > 128))) {
    return json({ ok: false, error: "INVALID_RESOURCE_ID" }, 400);
  }
  const row = await env.DB.prepare("SELECT * FROM experience_missions WHERE id = ? AND tenant_id = ? LIMIT 1").bind(missionId, tenantId).first();
  if (!row) return json({ ok: false, error: "MISSION_NOT_FOUND" }, 404);
  const evidenceRows = await env.DB.prepare("SELECT id, kind, reference, visibility, review_status AS reviewStatus, submitted_by_user_id AS submittedBy, submitted_at AS submittedAt FROM experience_evidence WHERE mission_id = ? AND tenant_id = ? ORDER BY submitted_at").bind(missionId, tenantId).all();
  const mission = { id: row.id, tenantId: row.tenant_id, ownerId: row.owner_user_id, title: row.title, objective: row.objective, status: row.status, successCriteria: (() => { try { const value = JSON.parse(row.success_criteria_json); return Array.isArray(value) ? value : []; } catch { return []; } })(), createdAt: row.created_at, updatedAt: row.updated_at, evidence: evidenceRows?.results || [] };

  if (path.endsWith("/evidence/upload") && request.method === "POST") {
    if (!env.TRACE_EVIDENCE || typeof env.TRACE_EVIDENCE.put !== "function") {
      return json({ ok: false, error: "TRACE_STORAGE_UNAVAILABLE" }, 503);
    }
    const contentType = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const kind = request.headers.get("x-evidence-kind") || "deliverable";
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(kind)) return json({ ok: false, error: "INVALID_EVIDENCE_KIND" }, 400);
    const evidenceId = crypto.randomUUID();
    let candidate;
    try {
      candidate = attachMissionEvidence(mission, {
        id: evidenceId, kind, reference: "pending-trace-upload", visibility: "private"
      }, actor);
    } catch (error) {
      return json({ ok: false, error: error.message || "INVALID_EVIDENCE" }, 400);
    }
    const uploaded = await readBinaryBody(request, 5 * 1024 * 1024);
    if (uploaded.error) return json({ ok: false, error: uploaded.error }, uploaded.error === "REQUEST_TOO_LARGE" ? 413 : 400);
    let stored;
    try {
      stored = await storeTraceEvidenceQuarantined({
        bucket: env.TRACE_EVIDENCE, tenantId, missionId, evidenceId,
        bytes: uploaded.bytes, contentType
      });
    } catch (error) {
      return json({ ok: false, error: error.message === "TRACE_STORAGE_UNAVAILABLE" ? error.message : "TRACE_UPLOAD_REJECTED" },
        error.message === "TRACE_STORAGE_UNAVAILABLE" ? 503 : 400);
    }
    const item = { ...candidate.evidence[candidate.evidence.length - 1], reference: stored.key };
    try {
      const result = await commitWithAudit(env, auth,
        env.DB.prepare("INSERT INTO experience_evidence (id, tenant_id, mission_id, submitted_by_user_id, kind, reference, visibility, review_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(item.id, tenantId, missionId, item.submittedBy, item.kind, item.reference, item.visibility, item.reviewStatus),
        { type: "EVIDENCE_QUARANTINED", action: "TRACE_UPLOAD" });
      if (result?.success !== true || Number(result.meta?.changes || 0) !== 1) throw new Error("TRACE_METADATA_COMMIT_UNCONFIRMED");
      return json({ ok: true, evidence: { ...item, storageState: "quarantined", sha256: stored.sha256, size: stored.size } }, 201);
    } catch {
      try { await env.TRACE_EVIDENCE.delete?.(stored.key); } catch {}
      return json({ ok: false, error: "TRACE_METADATA_COMMIT_UNCONFIRMED" }, 503);
    }
  }


  if (request.method === "GET" && !path.includes("/evidence")) return json({ ok: true, mission });

  if (path.endsWith("/evidence") && request.method === "POST") {
    const parsed = await readBody(request);
    if (parsed.error) return json({ ok: false, error: parsed.error }, parsed.error === "REQUEST_TOO_LARGE" ? 413 : 400);
    try {
      const next = attachMissionEvidence(mission, parsed.body, actor);
      const item = next.evidence[next.evidence.length - 1];
      const result = await commitWithAudit(env, auth, env.DB.prepare("INSERT INTO experience_evidence (id, tenant_id, mission_id, submitted_by_user_id, kind, reference, visibility, review_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(
        item.id, tenantId, missionId, item.submittedBy, item.kind, item.reference, item.visibility, item.reviewStatus
      ), { type: "EVIDENCE_SUBMITTED", action: "EVIDENCE_SUBMIT" });
      if (result?.success !== true) return json({ ok: false, error: "EVIDENCE_WRITE_UNCONFIRMED" }, 503);
      return json({ ok: true, evidence: item }, 201);
    } catch (error) { return json({ ok: false, error: error.message || "INVALID_EVIDENCE" }, /AUDIT|DATABASE|BATCH|UNCONFIRMED/.test(error.message || "") ? 503 : 400); }
  }

  if (evidenceId && path.endsWith("/review") && request.method === "PATCH") {
    const parsed = await readBody(request);
    if (parsed.error) return json({ ok: false, error: parsed.error }, parsed.error === "REQUEST_TOO_LARGE" ? 413 : 400);
    try {
      const next = reviewMissionEvidence(mission, evidenceId, parsed.body.decision, actor);
      const item = next.evidence.find((e) => e.id === evidenceId);
      const result = await commitWithAudit(env, auth, env.DB.prepare("UPDATE experience_evidence SET review_status = ?, reviewed_by_user_id = ?, reviewed_at = CURRENT_TIMESTAMP WHERE id = ? AND mission_id = ? AND tenant_id = ? AND review_status = 'pending'").bind(item.reviewStatus, actor.userId, evidenceId, missionId, tenantId), { type: "EVIDENCE_REVIEWED", action: "EVIDENCE_REVIEW" });
      if (result?.success !== true) return json({ ok: false, error: "EVIDENCE_REVIEW_UNCONFIRMED" }, 503);
      if (Number(result.meta?.changes || 0) !== 1) return json({ ok: false, error: "EVIDENCE_REVIEW_CONFLICT" }, 409);
      return json({ ok: true, evidence: item });
    } catch (error) { return json({ ok: false, error: error.message || "INVALID_EVIDENCE_REVIEW" }, /AUDIT|DATABASE|BATCH|UNCONFIRMED/.test(error.message || "") ? 503 : 400); }
  }

  if (request.method === "PATCH" && !evidenceId) {
    const parsed = await readBody(request);
    if (parsed.error) return json({ ok: false, error: parsed.error }, parsed.error === "REQUEST_TOO_LARGE" ? 413 : 400);
    try {
      const next = transitionMission(mission, parsed.body.status, actor);
      const result = await commitWithAudit(env, auth, env.DB.prepare("UPDATE experience_missions SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND tenant_id = ? AND status = ?").bind(next.status, missionId, tenantId, mission.status), { type: "MISSION_STATUS_CHANGED", action: "MISSION_TRANSITION" });
      if (result?.success !== true || Number(result.meta?.changes || 0) !== 1) return json({ ok: false, error: "MISSION_UPDATE_UNCONFIRMED" }, 409);
      return json({ ok: true, mission: next });
    } catch (error) { return json({ ok: false, error: error.message || "INVALID_TRANSITION" }, /AUDIT|DATABASE|BATCH|UNCONFIRMED/.test(error.message || "") ? 503 : 400); }
  }
  return json({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405);
}
