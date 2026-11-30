const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function normalizeOperationalCaseIdempotencyKey(value) {
  if (typeof value !== "string" || !UUID_V4.test(value)) return null;
  return value.toLowerCase();
}

function stableJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + stableJson(value[key])).join(",") + "}";
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function buildOperationalCaseIdempotencyIdentity(actor, key, input, scope) {
  if (!actor || typeof actor.id !== "string" || !actor.id || actor.role !== "gerante") return null;
  const normalizedKey = normalizeOperationalCaseIdempotencyKey(key);
  if (!normalizedKey) return null;
  return {
    scope: "operational-case:" + actor.role + ":" + actor.id,
    keyHash: await sha256Hex(normalizedKey),
    requestHash: await sha256Hex(stableJson({ actorId: actor.id, actorRole: actor.role, input, scope }))
  };
}

/**
 * Atomically reserves a manager case-intake key and creates the case, copilot
 * record, and audit row. A replay cannot insert another case because the
 * response_json predicate is bound to this request's random candidate ID.
 */
export async function reserveOperationalCaseIntake(db, identity, candidateCaseId, record, recommendation, actorRole, actorId) {
  if (!db || typeof db.batch !== "function" || !identity || !candidateCaseId || !record || !recommendation) {
    return { ok: false, error: "IDEMPOTENCY_STORAGE_UNAVAILABLE" };
  }
  const responseJson = JSON.stringify({ case_id: candidateCaseId, status: "WAITING_MANAGER" });
  const metadata = JSON.stringify({ caseType: record.case_type, impact: record.impact_level, source: record.source });
  try {
    const results = await db.batch([
      db.prepare("INSERT INTO idempotency_records (id,scope,idem_key,request_hash,response_json,status_code) VALUES(?,?,?,?,?,201) ON CONFLICT(scope,idem_key) DO NOTHING")
        .bind(crypto.randomUUID(), identity.scope, identity.keyHash, identity.requestHash, responseJson),
      db.prepare("INSERT INTO operational_cases (id,case_type,source,phase,priority,status,auto_mode,client_id,company_id,intervenant_id,mission_id,impact_level,description,context_json,proposed_solution_json,requires_manager) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM idempotency_records WHERE scope=? AND idem_key=? AND request_hash=? AND response_json=?)")
        .bind(candidateCaseId, record.case_type, record.source, record.phase, record.priority, "OPEN",
          record.auto_mode, record.client_id, record.company_id, record.intervenant_id, record.mission_id,
          record.impact_level, record.description, record.context_json, record.proposed_solution_json,
          record.requires_manager, identity.scope, identity.keyHash, identity.requestHash, responseJson),
      db.prepare("INSERT INTO copilot_log (id,case_id,action_type,recommendation,confidence,mode) SELECT ?,id,?,?,?,? FROM operational_cases WHERE id=? AND EXISTS (SELECT 1 FROM idempotency_records WHERE scope=? AND idem_key=? AND request_hash=? AND response_json=?)")
        .bind(crypto.randomUUID(), recommendation.action, JSON.stringify(recommendation.solution),
          recommendation.confidence, recommendation.mode, candidateCaseId,
          identity.scope, identity.keyHash, identity.requestHash, responseJson),
      db.prepare("INSERT INTO activity_journal (id,actor_type,actor_id,action,entity_type,entity_id,result,metadata_json) SELECT ?,?,?,?,'operational_case',?,'OK',? FROM operational_cases WHERE id=? AND EXISTS (SELECT 1 FROM idempotency_records WHERE scope=? AND idem_key=? AND request_hash=? AND response_json=?)")
        .bind(crypto.randomUUID(), actorRole, actorId, "CASE_CREATED", candidateCaseId, metadata,
          candidateCaseId, identity.scope, identity.keyHash, identity.requestHash, responseJson)
    ]);
    const saved = await db.prepare("SELECT request_hash,response_json,status_code FROM idempotency_records WHERE scope=? AND idem_key=? LIMIT 1")
      .bind(identity.scope, identity.keyHash).first();
    if (!saved) return { ok: false, error: "IDEMPOTENCY_RECORD_MISSING" };
    if (saved.request_hash !== identity.requestHash) return { ok: false, error: "IDEMPOTENCY_KEY_REUSED" };
    let response;
    try { response = JSON.parse(saved.response_json || ""); } catch { return { ok: false, error: "IDEMPOTENCY_RECORD_INVALID" }; }
    if (!response || typeof response.case_id !== "string") return { ok: false, error: "IDEMPOTENCY_RECORD_INVALID" };
    const existing = await db.prepare("SELECT id,status,proposed_solution_json FROM operational_cases WHERE id=? LIMIT 1")
      .bind(response.case_id).first();
    if (!existing) return { ok: false, error: "CASE_INTAKE_NOT_COMMITTED" };
    return {
      ok: true,
      created: saved.response_json === responseJson,
      caseId: response.case_id,
      status: existing.status || "OPEN",
      recommendation: (() => { try { return JSON.parse(existing.proposed_solution_json || "{}"); } catch { return null; } })()
    };
  } catch {
    return { ok: false, error: "IDEMPOTENCY_STORAGE_UNAVAILABLE" };
  }
}
