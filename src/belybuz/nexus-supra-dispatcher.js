import { Agent, getAgentByName } from "agents";

const MAX_TENANTS_PER_BATCH = 25;
const MAX_DISPATCH_ATTEMPTS = 3;
const MAX_FAILURE_RECORDS = 100;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}

/**
 * Global Preview dispatcher. This class is reached only from the Worker
 * scheduled handler through its private Durable Object binding; it is not
 * routed from the public fetch handler.
 *
 * It starts/refreshes tenant-scoped read-only supervisors. It does not invoke
 * specialist inference, access business records, or perform writes.
 */
export class NexusSupraDispatcher extends Agent {
  initialState = {
    cursor: "",
    lastRunAt: null,
    lastBatchCount: 0,
    lastDispatchedCount: 0,
    lastError: null,
    cycleCount: 0,
    failureAttempts: {},
    deadLetters: []
  };

  async onRequest(request) {
    const url = new URL(request.url);
    if (request.method !== "POST" || url.pathname !== "/dispatch") {
      return json({ ok: false, error: "NOT_FOUND" }, 404);
    }
    const result = await this.dispatchBatch();
    return json(result, result.ok ? 200 : (result.status || 503));
  }

  async dispatchTenant(organizationId) {
    const agent = await getAgentByName(this.env.NexusSupra, `org-${organizationId}`);
    return agent.scheduledSupervisorTick();
  }

  async dispatchBatch() {
    if (this.env?.NEXUS_DISPATCH_ENABLED !== "true") {
      return { ok: false, status: 503, error: "NEXUS_DISPATCH_DISABLED" };
    }
    if (!this.env?.DB || !this.env?.NexusSupra) {
      return { ok: false, status: 503, error: "DISPATCH_BINDINGS_UNAVAILABLE" };
    }

    const cursor = String(this.state?.cursor || "");
    let rows;
    try {
      const result = await this.env.DB.prepare(
        `SELECT o.id AS organization_id
           FROM organizations o
           JOIN organization_memberships m
             ON m.organization_id = o.id
            AND m.status = 'active'
            AND m.role = 'OWNER'
          WHERE o.status = 'active'
            AND o.id > ?
          GROUP BY o.id
          ORDER BY o.id
          LIMIT ?`
      ).bind(cursor, MAX_TENANTS_PER_BATCH).all();
      rows = result.results || [];
    } catch {
      const error = "TENANT_DISCOVERY_FAILED";
      this.setState({ ...this.state, lastRunAt: new Date().toISOString(), lastError: error });
      return { ok: false, status: 503, error };
    }

    if (!rows.length) {
      const cycleCount = Number(this.state?.cycleCount || 0) + (cursor ? 1 : 0);
      this.setState({
        ...this.state,
        cursor: "",
        lastRunAt: new Date().toISOString(),
        lastBatchCount: 0,
        lastDispatchedCount: 0,
        lastError: null,
        cycleCount
      });
      return { ok: true, dispatched: 0, batch_size: 0, cycle_complete: true };
    }

    let lastSuccessfulId = cursor;
    let dispatched = 0;
    let failedOrganizationId = null;
    let deadLettered = 0;
    const failureAttempts = { ...(this.state?.failureAttempts || {}) };
    const deadLetters = [...(this.state?.deadLetters || [])];

    for (const row of rows) {
      const organizationId = String(row.organization_id || "");
      if (!organizationId) continue;
      try {
        const heartbeat = await this.dispatchTenant(organizationId);
        if (!heartbeat || !Array.isArray(heartbeat.checks)) {
          failedOrganizationId = organizationId;
          break;
        }
        lastSuccessfulId = organizationId;
        dispatched += 1;
        delete failureAttempts[organizationId];
      } catch {
        const attempts = Number(failureAttempts[organizationId]?.attempts || 0) + 1;
        if (attempts >= MAX_DISPATCH_ATTEMPTS) {
          deadLetters.push({
            organization_id: organizationId,
            attempts,
            reason: "TENANT_SUPERVISOR_TICK_FAILED",
            dead_lettered_at: new Date().toISOString()
          });
          while (deadLetters.length > MAX_FAILURE_RECORDS) deadLetters.shift();
          delete failureAttempts[organizationId];
          lastSuccessfulId = organizationId;
          deadLettered += 1;
          continue;
        }
        failureAttempts[organizationId] = {
          attempts,
          last_failed_at: new Date().toISOString(),
          reason: "TENANT_SUPERVISOR_TICK_FAILED"
        };
        failedOrganizationId = organizationId;
        break;
      }
    }

    this.setState({
      ...this.state,
      cursor: lastSuccessfulId,
      lastRunAt: new Date().toISOString(),
      lastBatchCount: rows.length,
      lastDispatchedCount: dispatched,
      failureAttempts: Object.fromEntries(Object.entries(failureAttempts).slice(-MAX_FAILURE_RECORDS)),
      deadLetters,
      lastError: failedOrganizationId ? "TENANT_SUPERVISOR_TICK_FAILED" : null
    });

    return {
      ok: !failedOrganizationId,
      status: failedOrganizationId ? 503 : 200,
      dispatched,
      batch_size: rows.length,
      cursor: lastSuccessfulId,
      retry_pending: failedOrganizationId !== null,
      dead_lettered: deadLettered
    };
  }
}
