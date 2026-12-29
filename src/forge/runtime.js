import { DurableObject } from "cloudflare:workers";
import { canTransitionForgeStatus } from "./state-machine.js";
import { inspectAdvisoryResult, isExactAdvisoryReplay } from "./advisory-integrity.js";
import { inspectForgeObjective } from "./objective-integrity.js";

const TASK_ID = /^[a-f0-9]{64}$/;
const ORG_ID = /^[A-Za-z0-9_-]{1,128}$/;
const HASH = /^[a-f0-9]{64}$/;
const QUEUE_ID = /^nexus-specialist-[a-f0-9]{64}$/;
const AGENTS = new Set(["engineering", "cyber", "auditor"]);
const STATUSES = new Set(["QUEUING", "QUEUED", "RUNNING", "PARTIAL", "BLOCKED", "FAILED", "ADVISORY_READY"]);

function validText(value, min, max) {
  return typeof value === "string" && value.trim().length >= min &&
    value.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value);
}

function parseJson(value, fallback) {
  try { return JSON.parse(value ?? ""); } catch { return fallback; }
}

function parseObject(value) {
  const parsed = parseJson(value, {});
  return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
}

function publicJob(row) {
  if (!row) return null;
  const resultIsFresh = row.result_json && row.result_expires_at &&
    Date.parse(row.result_expires_at) > Date.now();
  return {
    task_id: row.task_id,
    organization_id: row.organization_id,
    domains: parseJson(row.domains_json, []),
    risk: row.risk,
    status: row.status,
    queue_ids: parseObject(row.queue_ids_json),
    result_hash: row.result_hash || null,
    result: resultIsFresh ? parseJson(row.result_json, null) : null,
    result_expires_at: row.result_expires_at || null,
    last_error_code: row.last_error_code || null,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

/**
 * Per-organization durable coordination ledger for FORGE.
 *
 * The Durable Object is only reachable through the API Worker's private
 * binding. It has no public fetch handler. It stores task metadata and
 * specialist queue references, never session cookies, secrets, source files
 * or customer documents. Advisory results expire after seven days.
 */
export class ForgeRuntime extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS forge_jobs (
          task_id TEXT PRIMARY KEY NOT NULL,
          organization_id TEXT NOT NULL,
          objective TEXT NOT NULL,
          objective_hash TEXT NOT NULL CHECK(length(objective_hash) = 64),
          domains_json TEXT NOT NULL,
          risk TEXT NOT NULL CHECK(risk = 'MEDIUM'),
          status TEXT NOT NULL CHECK(status IN ('QUEUING','QUEUED','RUNNING','PARTIAL','BLOCKED','FAILED','ADVISORY_READY')),
          queue_ids_json TEXT NOT NULL DEFAULT '{}',
          result_hash TEXT,
          result_json TEXT,
          result_expires_at TEXT,
          last_error_code TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS forge_audit_events (
          event_id TEXT PRIMARY KEY NOT NULL,
          task_id TEXT NOT NULL,
          event_type TEXT NOT NULL,
          details_json TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL
        )
      `);
      this.ctx.storage.sql.exec("CREATE INDEX IF NOT EXISTS idx_forge_jobs_status ON forge_jobs(status, updated_at)");
      this.ctx.storage.sql.exec("CREATE INDEX IF NOT EXISTS idx_forge_audit_task ON forge_audit_events(task_id, created_at)");
      this.ctx.storage.sql.exec(`
        CREATE TRIGGER IF NOT EXISTS trg_forge_audit_no_update
        BEFORE UPDATE ON forge_audit_events
        BEGIN SELECT RAISE(ABORT, 'FORGE_AUDIT_APPEND_ONLY'); END
      `);
      this.ctx.storage.sql.exec(`
        CREATE TRIGGER IF NOT EXISTS trg_forge_audit_no_delete
        BEFORE DELETE ON forge_audit_events
        BEGIN SELECT RAISE(ABORT, 'FORGE_AUDIT_APPEND_ONLY'); END
      `);
    });
  }

  #audit(taskId, eventType, details = {}) {
    this.ctx.storage.sql.exec(
      "INSERT INTO forge_audit_events(event_id,task_id,event_type,details_json,created_at) VALUES(?,?,?,?,?)",
      crypto.randomUUID(), taskId, eventType, JSON.stringify(details), new Date().toISOString()
    );
  }

  #readRow(taskId, organizationId) {
    const rows = this.ctx.storage.sql.exec(
      "SELECT * FROM forge_jobs WHERE task_id = ? AND organization_id = ? LIMIT 1",
      taskId, organizationId
    ).toArray();
    return rows[0] || null;
  }

  async #scheduleExpiryAlarm() {
    const rows = this.ctx.storage.sql.exec(
      "SELECT MIN(result_expires_at) AS next_expiry FROM forge_jobs WHERE result_json IS NOT NULL AND result_expires_at IS NOT NULL"
    ).toArray();
    const nextExpiry = rows[0]?.next_expiry;
    if (nextExpiry) {
      await this.ctx.storage.setAlarm(Math.max(Date.now() + 1000, Date.parse(nextExpiry)));
    } else {
      await this.ctx.storage.deleteAlarm();
    }
  }

  async #purgeExpiredResults() {
    const now = new Date().toISOString();
    const expired = this.ctx.storage.sql.exec(
      "SELECT task_id FROM forge_jobs WHERE result_json IS NOT NULL AND result_expires_at IS NOT NULL AND result_expires_at <= ?",
      now
    ).toArray();
    for (const row of expired) {
      this.ctx.storage.sql.exec(
        "UPDATE forge_jobs SET result_json = NULL, result_expires_at = NULL, updated_at = ? WHERE task_id = ?",
        now,
        row.task_id
      );
      this.#audit(row.task_id, "ADVISORY_RESULT_EXPIRED", {});
    }
    await this.#scheduleExpiryAlarm();
  }

  async alarm() {
    await this.#purgeExpiredResults();
  }

  async createJob(input) {
    if (!input || typeof input !== "object" || Array.isArray(input) ||
        !TASK_ID.test(input.task_id || "") ||
        !ORG_ID.test(input.organization_id || "") ||
        !validText(input.objective, 12, 1000) ||
        !HASH.test(input.objective_hash || "") ||
        input.risk !== "MEDIUM" ||
        JSON.stringify(input.domains) !== JSON.stringify(["ENGINEERING", "SECURITY"])) {
      return { ok: false, error: "INVALID_FORGE_JOB" };
    }
    const integrity = await inspectForgeObjective(input.objective, input.objective_hash);
    if (!integrity.ok) return { ok: false, error: integrity.reason };

    const existing = this.#readRow(input.task_id, input.organization_id);
    if (existing) {
      if (existing.objective_hash !== input.objective_hash || existing.objective !== input.objective) {
        return { ok: false, error: "FORGE_IDEMPOTENCY_CONFLICT" };
      }
      return { ok: true, duplicate: true, job: publicJob(existing) };
    }

    const now = new Date().toISOString();
    this.ctx.storage.sql.exec(
      `INSERT INTO forge_jobs
        (task_id,organization_id,objective,objective_hash,domains_json,risk,status,queue_ids_json,created_at,updated_at)
       VALUES(?,?,?,?,?,'MEDIUM','QUEUING','{}',?,?)`,
      input.task_id, input.organization_id, input.objective, input.objective_hash,
      JSON.stringify(input.domains), now, now
    );
    this.#audit(input.task_id, "JOB_CREATED", { domains: input.domains, risk: "MEDIUM" });
    return { ok: true, duplicate: false, job: publicJob(this.#readRow(input.task_id, input.organization_id)) };
  }

  async recordQueueItem(input) {
    if (!input || typeof input !== "object" || Array.isArray(input) ||
        !TASK_ID.test(input.task_id || "") ||
        !ORG_ID.test(input.organization_id || "") ||
        !AGENTS.has(input.agent_id) ||
        !QUEUE_ID.test(input.queue_id || "")) {
      return { ok: false, error: "INVALID_FORGE_QUEUE_ITEM" };
    }
    const row = this.#readRow(input.task_id, input.organization_id);
    if (!row) return { ok: false, error: "FORGE_JOB_NOT_FOUND" };

    const queueIds = parseObject(row.queue_ids_json);
    if (queueIds[input.agent_id] && queueIds[input.agent_id] !== input.queue_id) {
      return { ok: false, error: "FORGE_QUEUE_ID_CONFLICT" };
    }
    if (queueIds[input.agent_id] === input.queue_id) {
      return { ok: true, duplicate: true, job: publicJob(row) };
    }

    queueIds[input.agent_id] = input.queue_id;
    const completeSet = ["engineering", "cyber", "auditor"].every((agent) => typeof queueIds[agent] === "string");
    const status = completeSet ? "QUEUED" : "QUEUING";
    if (!canTransitionForgeStatus(row.status, status)) {
      return { ok: false, error: "FORGE_INVALID_STATUS_TRANSITION" };
    }
    const now = new Date().toISOString();
    this.ctx.storage.sql.exec(
      "UPDATE forge_jobs SET queue_ids_json = ?, status = ?, updated_at = ? WHERE task_id = ? AND organization_id = ?",
      JSON.stringify(queueIds), status, now, input.task_id, input.organization_id
    );
    this.#audit(input.task_id, "SPECIALIST_QUEUED", { agent_id: input.agent_id, queue_id: input.queue_id });
    return { ok: true, duplicate: false, job: publicJob(this.#readRow(input.task_id, input.organization_id)) };
  }

  async setStatus(input) {
    if (!input || typeof input !== "object" || Array.isArray(input) ||
        !TASK_ID.test(input.task_id || "") ||
        !ORG_ID.test(input.organization_id || "") ||
        !STATUSES.has(input.status) ||
        (input.result_hash != null && !HASH.test(input.result_hash)) ||
        (input.status !== "ADVISORY_READY" && (input.result_hash != null || input.result != null)) ||
        (input.error_code != null && !/^[A-Z0-9_]{1,80}$/.test(input.error_code))) {
      return { ok: false, error: "INVALID_FORGE_STATUS" };
    }
    let row = this.#readRow(input.task_id, input.organization_id);
    if (!row) return { ok: false, error: "FORGE_JOB_NOT_FOUND" };
    if (!canTransitionForgeStatus(row.status, input.status)) {
      return { ok: false, error: "FORGE_INVALID_STATUS_TRANSITION" };
    }
    const queueIds = parseObject(row.queue_ids_json);
    const completeSet = ["engineering", "cyber", "auditor"].every((agent) => typeof queueIds[agent] === "string");
    let resultJson = null;
    let resultExpiresAt = null;
    if (input.status === "ADVISORY_READY") {
      if (!completeSet) {
        return { ok: false, error: "FORGE_ADVISORY_RESULT_INVALID" };
      }
    }
    if (input.status === "ADVISORY_READY") {
      const integrity = await inspectAdvisoryResult(input.result, input.result_hash);
      if (!integrity.ok) return { ok: false, error: integrity.reason };
      // The digest operation yields. Re-read after the await so concurrent
      // callers cannot both validate against the same pre-terminal snapshot.
      row = this.#readRow(input.task_id, input.organization_id);
      if (!row) return { ok: false, error: "FORGE_JOB_NOT_FOUND" };
      if (!canTransitionForgeStatus(row.status, input.status)) {
        return { ok: false, error: "FORGE_INVALID_STATUS_TRANSITION" };
      }
      if (row.status === "ADVISORY_READY") {
        const candidate = {
          status: "ADVISORY_READY",
          result_hash: integrity.hash,
          result_json: integrity.serialized
        };
        if (isExactAdvisoryReplay(row, candidate)) {
          return { ok: true, duplicate: true, job: publicJob(row) };
        }
        return { ok: false, error: "FORGE_TERMINAL_STATE" };
      }
      resultJson = integrity.serialized;
      resultExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    } else if (row.status === "ADVISORY_READY") {
      return { ok: false, error: "FORGE_TERMINAL_STATE" };
    }

    const now = new Date().toISOString();
    this.ctx.storage.sql.exec(
      `UPDATE forge_jobs SET status = ?, result_hash = COALESCE(?, result_hash),
        result_json = COALESCE(?, result_json), result_expires_at = COALESCE(?, result_expires_at),
        last_error_code = ?, updated_at = ? WHERE task_id = ? AND organization_id = ?`,
      input.status, input.result_hash || null, resultJson, resultExpiresAt,
      input.error_code || null, now, input.task_id, input.organization_id
    );
    this.#audit(input.task_id, "JOB_STATUS_CHANGED", {
      status: input.status, error_code: input.error_code || null,
      result_hash: input.result_hash || null
    });
    if (input.status === "ADVISORY_READY") await this.#scheduleExpiryAlarm();
    return { ok: true, job: publicJob(this.#readRow(input.task_id, input.organization_id)) };
  }

  async getJob(input) {
    await this.#purgeExpiredResults();
    if (!input || !TASK_ID.test(input.task_id || "") || !ORG_ID.test(input.organization_id || "")) {
      return { ok: false, error: "INVALID_FORGE_JOB_REFERENCE" };
    }
    const row = this.#readRow(input.task_id, input.organization_id);
    if (!row) return { ok: false, error: "FORGE_JOB_NOT_FOUND" };
    return { ok: true, job: publicJob(row) };
  }

  async getJobForReconciliation(input) {
    await this.#purgeExpiredResults();
    if (!input || !TASK_ID.test(input.task_id || "") || !ORG_ID.test(input.organization_id || "")) {
      return { ok: false, error: "INVALID_FORGE_JOB_REFERENCE" };
    }
    const row = this.#readRow(input.task_id, input.organization_id);
    if (!row) return { ok: false, error: "FORGE_JOB_NOT_FOUND" };
    return { ok: true, job: { ...publicJob(row), objective: row.objective, objective_hash: row.objective_hash } };
  }

  async health() {
    const row = this.ctx.storage.sql.exec("SELECT COUNT(*) AS total FROM forge_jobs").toArray()[0];
    return {
      ok: true, service: "FORGE_DURABLE_COORDINATION",
      mode: "GOVERNED_ADVISORY_ONLY",
      jobs_recorded: Number(row?.total || 0),
      writes_to_product_data: false,
      production_actions: false
    };
  }
}
