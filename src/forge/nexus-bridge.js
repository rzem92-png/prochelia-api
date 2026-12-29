const QUEUE_PATH = "/api/forge/nexus/queue";
const JOB_PATH = /^\/api\/forge\/nexus\/jobs\/([a-f0-9]{64})$/;
const PRIMARY_AGENTS = Object.freeze(["engineering", "cyber"]);
const AUDITOR_AGENT = "auditor";
const TASK_AGENTS = Object.freeze([...PRIMARY_AGENTS, AUDITOR_AGENT]);
const TASK_DOMAINS = Object.freeze(["ENGINEERING", "SECURITY"]);
const MAX_BODY_BYTES = 2048;

function jsonResponse(body, status, request, env) {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  });
  const origin = request.headers.get("origin");
  if (origin && isAllowedOrigin(origin, env)) {
    headers.set("access-control-allow-origin", origin);
    headers.set("access-control-allow-credentials", "true");
    headers.set("vary", "Origin");
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function isAllowedOrigin(origin, env) {
  const configured = env?.CORS_ORIGIN;
  const values = Array.isArray(configured) ? configured :
    typeof configured === "string" ? configured.split(",") : [];
  return values.map((value) => String(value).trim()).filter(Boolean).some((rule) => {
    if (rule === origin) return true;
    if (!rule.startsWith("https://*.")) return false;
    try {
      const parsed = new URL(origin);
      const suffix = rule.slice("https://*".length);
      return parsed.protocol === "https:" && parsed.origin === origin &&
        parsed.hostname.endsWith(suffix) && parsed.hostname.length > suffix.length;
    } catch { return false; }
  });
}

function sessionCookie(request) {
  const raw = request.headers.get("cookie") || "";
  if (raw.length > 4096) return null;
  const pair = raw.split(";").map((part) => part.trim())
    .find((part) => part.startsWith("prochelia_session="));
  if (!pair) return null;
  const value = pair.slice("prochelia_session=".length);
  return /^[A-Za-z0-9._~-]{16,512}$/.test(value) ? pair : null;
}

function validObjective(value) {
  if (typeof value !== "string" || value.trim().length < 12 || value.length > 1000) return false;
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) return false;
  if (/\bBearer\s+[A-Za-z0-9._~+\/-]{16,}|(?:api[_-]?key|password|secret)\s*[:=]\s*\S{12,}|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(value)) return false;
  return true;
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function readJsonLimited(request) {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > MAX_BODY_BYTES) return { ok: false, status: 413, error: "INPUT_TOO_LARGE" };
  try {
    const reader = request.body?.getReader();
    if (!reader) return { ok: false, status: 400, error: "INVALID_JSON" };
    const chunks = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel();
        return { ok: false, status: 413, error: "INPUT_TOO_LARGE" };
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return { ok: true, payload: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) };
  } catch {
    return { ok: false, status: 400, error: "INVALID_JSON" };
  }
}

function nexusRequest(env, organizationId, cookie, path, method, body) {
  const headers = new Headers({ cookie, "x-organization-id": organizationId });
  if (body !== undefined) headers.set("content-type", "application/json");
  const request = new Request(
    `https://nexus.internal/agents/nexus-supra/org-${encodeURIComponent(organizationId)}${path}`,
    { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }
  );
  return env.NEXUS_SUPRA.fetch(request);
}

async function readNexusJson(response) {
  try {
    const body = await response.json();
    return body && typeof body === "object" && !Array.isArray(body) ? body : null;
  } catch { return null; }
}

function runtimeFor(env, organizationId) {
  if (!env?.FORGE_RUNTIME || typeof env.FORGE_RUNTIME.getByName !== "function") return null;
  return env.FORGE_RUNTIME.getByName(`org-${organizationId}`);
}

async function enqueueNexusSpecialist(env, organizationId, cookie, taskId, objective, agentId) {
  let response;
  let body;
  try {
    response = await nexusRequest(env, organizationId, cookie, "/team/collaborate/queue", "POST", {
      task_id: taskId,
      objective,
      domains: [...TASK_DOMAINS],
      risk: "MEDIUM",
      agent_id: agentId
    });
    body = await readNexusJson(response);
  } catch { body = null; }
  if (!response?.ok || !body?.ok || typeof body.queue_id !== "string" ||
      !/^nexus-specialist-[a-f0-9]{64}$/.test(body.queue_id)) {
    return {
      ok: false,
      retryable: response?.status >= 500 || response?.status === 429,
      status: response?.status || 503
    };
  }
  return { ok: true, queue_id: body.queue_id, duplicate: Boolean(body.duplicate) };
}

async function readNexusSpecialistStatus(env, organizationId, cookie, queueId, agentId) {
  if (!queueId) return { agent_id: agentId, status: "NOT_QUEUED", report_available: false };
  let response;
  let body;
  try {
    response = await nexusRequest(env, organizationId, cookie,
      `/team/collaborate/queue/${encodeURIComponent(queueId)}`, "GET");
    body = await readNexusJson(response);
  } catch { body = null; }
  if (!response?.ok || !body?.ok) return null;
  // A generic truthy payload is not proof that this queue item returned the
  // report for the specialist we asked for. Require a structured report with
  // an exact specialist identity before advancing the collaboration gate.
  const report = body.report;
  const reportAvailable = Boolean(
    report && typeof report === "object" && !Array.isArray(report) &&
    report.agent_id === agentId &&
    typeof report.summary === "string" &&
    report.summary.trim().length >= 12 &&
    report.summary.length <= 8000 &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(report.summary)
  );
  return { agent_id: agentId, status: body.status, report_available: reportAvailable };
}

/**
 * Preview-only bridge to NEXUS SUPRA. The API entrypoint supplies a
 * verified canonical session and active OWNER membership before any runtime
 * access. Only the session cookie and selected organization header are
 * forwarded to NEXUS; cookies are never persisted in FORGE state.
 */
export async function handleForgeNexusBridge(request, env, authorize) {
  const url = new URL(request.url);
  const isQueue = url.pathname === QUEUE_PATH;
  const jobMatch = url.pathname.match(JOB_PATH);
  if (!isQueue && !jobMatch) return null;
  // The bridge is Preview-only even if the common API entrypoint imports it.
  // Production and unknown environments must not expose these endpoints.
  if (String(env?.APP_ENV || "").trim().toLowerCase() !== "preview") {
    return jsonResponse({ ok: false, error: "PREVIEW_ONLY" }, 404, request, env);
  }
  if (request.method === "OPTIONS") return null;
  if (request.method !== (isQueue ? "POST" : "GET")) {
    return jsonResponse({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405, request, env);
  }
  const origin = request.headers.get("origin");
  if (origin && !isAllowedOrigin(origin, env)) {
    return jsonResponse({ ok: false, error: "ORIGIN_NOT_ALLOWED" }, 403, request, env);
  }
  const cookie = sessionCookie(request);
  if (!cookie) return jsonResponse({ ok: false, error: "UNAUTHENTICATED" }, 401, request, env);
  const organizationId = String(request.headers.get("x-organization-id") || "").trim();
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(organizationId)) {
    return jsonResponse({ ok: false, error: "ACTIVE_ORGANIZATION_REQUIRED" }, 400, request, env);
  }
  // A cookie-shaped string is not authentication. The API entrypoint must
  // resolve a live session and an active OWNER membership before FORGE may
  // touch its Durable Object or return a previously stored advisory.
  if (typeof authorize !== "function") {
    return jsonResponse({ ok: false, error: "FORGE_AUTHORIZATION_UNAVAILABLE" }, 503, request, env);
  }
  let authorization;
  try {
    authorization = await authorize(request, organizationId);
  } catch {
    authorization = null;
  }
  if (!authorization?.ok) {
    return jsonResponse({
      ok: false,
      error: authorization?.error || "FORGE_ACCESS_DENIED"
    }, authorization?.status || 403, request, env);
  }
  if (authorization.organization_id !== organizationId) {
    return jsonResponse({ ok: false, error: "FORGE_ORGANIZATION_SCOPE_MISMATCH" }, 403, request, env);
  }
  if (!env?.NEXUS_SUPRA || typeof env.NEXUS_SUPRA.fetch !== "function") {
    return jsonResponse({ ok: false, error: "NEXUS_PREVIEW_BRIDGE_UNAVAILABLE" }, 503, request, env);
  }
  const runtime = runtimeFor(env, organizationId);
  if (!runtime) return jsonResponse({ ok: false, error: "FORGE_RUNTIME_UNAVAILABLE" }, 503, request, env);

  if (isQueue) {
    const parsed = await readJsonLimited(request);
    if (!parsed.ok) return jsonResponse({ ok: false, error: parsed.error }, parsed.status, request, env);
    const payload = parsed.payload;
    if (!payload || typeof payload !== "object" || Array.isArray(payload) ||
        Object.keys(payload).some((key) => !["objective", "idempotency_key"].includes(key)) ||
        !validObjective(payload.objective) ||
        typeof payload.idempotency_key !== "string" ||
        !/^[A-Za-z0-9._:-]{16,128}$/.test(payload.idempotency_key)) {
      return jsonResponse({ ok: false, error: "INVALID_FORGE_COLLABORATION_REQUEST" }, 400, request, env);
    }

    const taskId = await sha256Hex(`${organizationId}:${payload.idempotency_key}`);
    const objectiveHash = await sha256Hex(payload.objective);
    const created = await runtime.createJob({
      task_id: taskId, organization_id: organizationId,
      objective: payload.objective, objective_hash: objectiveHash,
      domains: [...TASK_DOMAINS], risk: "MEDIUM"
    });
    if (!created?.ok) {
      const status = created?.error === "FORGE_IDEMPOTENCY_CONFLICT" ? 409 : 503;
      return jsonResponse({ ok: false, error: created?.error || "FORGE_RUNTIME_WRITE_FAILED" }, status, request, env);
    }
    if (created.job?.status === "ADVISORY_READY") {
      return jsonResponse({
        ok: true, mode: "NEXUS_GOVERNED_ADVISORY", task_id: taskId,
        status: "ADVISORY_READY", result: created.job.result, execution_enabled: false
      }, 200, request, env);
    }

    const queueIds = created.job?.queue_ids || {};
    const queued = [];
    // Queue the two primary specialists first. NEXUS requires their reports
    // before its independent auditor is allowed to run.
    for (const agentId of PRIMARY_AGENTS) {
      if (queueIds[agentId]) {
        queued.push({ agent_id: agentId, queued: true, duplicate: true });
        continue;
      }
      const result = await enqueueNexusSpecialist(
        env, organizationId, cookie, taskId, payload.objective, agentId
      );
      if (!result.ok) {
        // Preserve a retryable first-enqueue failure as QUEUING. FAILED is
        // terminal in the FORGE state machine, so persisting it here would make
        // the same idempotency key impossible to retry after a transient 429/5xx.
        const failureStatus = queued.length ? "PARTIAL" :
          result.retryable ? "QUEUING" : "FAILED";
        await runtime.setStatus({
          task_id: taskId, organization_id: organizationId,
          status: failureStatus,
          error_code: "NEXUS_SPECIALIST_ENQUEUE_FAILED"
        });
        return jsonResponse({
          ok: false, error: "NEXUS_SPECIALIST_ENQUEUE_FAILED", task_id: taskId,
          queued_agents: queued.map((item) => item.agent_id), retryable: result.retryable
        }, result.retryable ? 503 : 502, request, env);
      }
      const recorded = await runtime.recordQueueItem({
        task_id: taskId, organization_id: organizationId,
        agent_id: agentId, queue_id: result.queue_id
      });
      if (!recorded?.ok) {
        await runtime.setStatus({
          task_id: taskId, organization_id: organizationId,
          status: "PARTIAL", error_code: "FORGE_QUEUE_LEDGER_WRITE_FAILED"
        });
        return jsonResponse({ ok: false, error: "FORGE_QUEUE_LEDGER_WRITE_FAILED", task_id: taskId }, 503, request, env);
      }
      queued.push({ agent_id: agentId, queued: true, duplicate: result.duplicate });
    }

    const job = await runtime.getJob({ task_id: taskId, organization_id: organizationId });
    return jsonResponse({
      ok: true, mode: "NEXUS_GOVERNED_ADVISORY", task_id: taskId,
      status: job.job.status, specialists: queued,
      independent_audit_required: true, execution_enabled: false,
      note: "NEXUS SUPRA lance ENGINEERING et CYBER. AUDITOR sera déclenché uniquement après réception de leurs deux rapports."
    }, 202, request, env);
  }

  const taskId = jobMatch[1];
  const found = await runtime.getJobForReconciliation({ task_id: taskId, organization_id: organizationId });
  if (!found?.ok) return jsonResponse({ ok: false, error: found?.error || "FORGE_JOB_NOT_FOUND" }, 404, request, env);
  const job = found.job;
  if (job.status === "ADVISORY_READY") {
    return jsonResponse({
      ok: true, mode: "NEXUS_GOVERNED_ADVISORY", task_id: taskId,
      status: job.status, result: job.result, result_hash: job.result_hash, execution_enabled: false
    }, 200, request, env);
  }

  const queueIds = job.queue_ids || {};
  const primaryStatuses = [];
  for (const agentId of PRIMARY_AGENTS) {
    const status = await readNexusSpecialistStatus(env, organizationId, cookie, queueIds[agentId], agentId);
    if (!status) return jsonResponse({ ok: false, error: "NEXUS_STATUS_UNAVAILABLE", task_id: taskId }, 503, request, env);
    primaryStatuses.push(status);
  }

  const primaryComplete = primaryStatuses.every((item) =>
    item.status === "SUCCEEDED" && item.report_available
  );
  if (!primaryComplete) {
    const blocked = primaryStatuses.some((item) =>
      ["FAILED", "REQUIRES_REVIEW", "NOT_QUEUED"].includes(item.status)
    );
    const running = primaryStatuses.some((item) => ["RUNNING", "RETRYING"].includes(item.status));
    const nextStatus = blocked ? "PARTIAL" : running ? "RUNNING" : "QUEUED";
    const updated = await runtime.setStatus({
      task_id: taskId, organization_id: organizationId,
      status: nextStatus, error_code: blocked ? "NEXUS_PRIMARY_SPECIALIST_BLOCKED" : null
    });
    if (!updated?.ok) return jsonResponse({ ok: false, error: "FORGE_RUNTIME_STATUS_WRITE_FAILED" }, 503, request, env);
    return jsonResponse({
      ok: true, mode: "NEXUS_GOVERNED_ADVISORY", task_id: taskId,
      status: nextStatus, specialists: primaryStatuses, execution_enabled: false
    }, 202, request, env);
  }

  if (!queueIds[AUDITOR_AGENT]) {
    const auditor = await enqueueNexusSpecialist(
      env, organizationId, cookie, taskId, job.objective, AUDITOR_AGENT
    );
    if (!auditor.ok) {
      await runtime.setStatus({
        task_id: taskId, organization_id: organizationId,
        status: "PARTIAL", error_code: "NEXUS_AUDITOR_ENQUEUE_FAILED"
      });
      return jsonResponse({
        ok: false, error: "NEXUS_AUDITOR_ENQUEUE_FAILED", task_id: taskId,
        specialists: primaryStatuses, retryable: auditor.retryable
      }, auditor.retryable ? 503 : 502, request, env);
    }
    const recorded = await runtime.recordQueueItem({
      task_id: taskId, organization_id: organizationId,
      agent_id: AUDITOR_AGENT, queue_id: auditor.queue_id
    });
    if (!recorded?.ok) {
      await runtime.setStatus({
        task_id: taskId, organization_id: organizationId,
        status: "PARTIAL", error_code: "FORGE_AUDITOR_LEDGER_WRITE_FAILED"
      });
      return jsonResponse({ ok: false, error: "FORGE_AUDITOR_LEDGER_WRITE_FAILED", task_id: taskId }, 503, request, env);
    }
    return jsonResponse({
      ok: true, mode: "NEXUS_GOVERNED_ADVISORY", task_id: taskId,
      status: "QUEUED",
      specialists: [...primaryStatuses, { agent_id: AUDITOR_AGENT, status: "QUEUED", report_available: false }],
      independent_audit_required: true, execution_enabled: false
    }, 202, request, env);
  }

  const auditorStatus = await readNexusSpecialistStatus(
    env, organizationId, cookie, queueIds[AUDITOR_AGENT], AUDITOR_AGENT
  );
  if (!auditorStatus) return jsonResponse({ ok: false, error: "NEXUS_AUDITOR_STATUS_UNAVAILABLE", task_id: taskId }, 503, request, env);
  const statuses = [...primaryStatuses, auditorStatus];
  const complete = auditorStatus.status === "SUCCEEDED" && auditorStatus.report_available;

  if (complete) {
    let response;
    let result;
    try {
      response = await nexusRequest(env, organizationId, cookie, "/team/collaborate", "POST", {
        task_id: taskId, objective: job.objective, domains: [...TASK_DOMAINS], risk: "MEDIUM"
      });
      result = await readNexusJson(response);
    } catch { result = null; }
    if (!response?.ok || !result?.ok || !result.result) {
      await runtime.setStatus({
        task_id: taskId, organization_id: organizationId,
        status: "BLOCKED", error_code: "NEXUS_RECONCILIATION_BLOCKED"
      });
      return jsonResponse({
        ok: false, error: result?.error || "NEXUS_RECONCILIATION_BLOCKED",
        task_id: taskId, specialists: statuses, execution_enabled: false
      }, 409, request, env);
    }
    const resultHash = await sha256Hex(JSON.stringify(result.result));
    const updated = await runtime.setStatus({
      task_id: taskId, organization_id: organizationId,
      status: "ADVISORY_READY", result_hash: resultHash, result: result.result
    });
    if (!updated?.ok) return jsonResponse({ ok: false, error: "FORGE_RUNTIME_STATUS_WRITE_FAILED" }, 503, request, env);
    return jsonResponse({
      ok: true, mode: "NEXUS_GOVERNED_ADVISORY", task_id: taskId,
      status: "ADVISORY_READY", result: result.result, specialists: statuses,
      execution_enabled: false,
      authority: { tools: false, writes: false, financial_execution: false, legal_commitments: false, production_actions: false }
    }, 200, request, env);
  }

  const blocked = ["FAILED", "REQUIRES_REVIEW"].includes(auditorStatus.status);
  const running = ["RUNNING", "RETRYING"].includes(auditorStatus.status);
  const nextStatus = blocked ? "BLOCKED" : running ? "RUNNING" : "QUEUED";
  const updated = await runtime.setStatus({
    task_id: taskId, organization_id: organizationId,
    status: nextStatus, error_code: blocked ? "NEXUS_AUDITOR_BLOCKED" : null
  });
  if (!updated?.ok) return jsonResponse({ ok: false, error: "FORGE_RUNTIME_STATUS_WRITE_FAILED" }, 503, request, env);
  return jsonResponse({
    ok: true, mode: "NEXUS_GOVERNED_ADVISORY", task_id: taskId,
    status: nextStatus, specialists: statuses, execution_enabled: false
  }, 202, request, env);
}
