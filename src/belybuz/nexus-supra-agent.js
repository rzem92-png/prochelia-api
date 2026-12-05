import { Agent } from "agents";

const REQUIRED_TABLES = ["users", "sessions", "missions", "activity_journal"];

function response(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}

/**
 * NEXUS SUPRA — first deployable runtime tranche.
 *
 * Scope in this release:
 * - durable Cloudflare Agent instance and SQLite-backed state;
 * - hourly scheduled, read-only platform heartbeat;
 * - no GitHub, Cloudflare control-plane, Stripe, customer-data or write tools;
 * - no financial execution, deployment, migration or production authority.
 *
 * The agent is intentionally an observer until tenant authorization, tool
 * adapters, approval ledger, budgets and kill switch have passed review.
 */
export class NexusSupraAgent extends Agent {
  initialState = {
    name: "NEXUS SUPRA",
    version: 1,
    mode: "READ_ONLY_GOVERNED",
    status: "BOOTSTRAPPING",
    lastHeartbeatAt: null,
    heartbeatCount: 0,
    checks: [],
    lastError: null
  };

  async onStart() {
    // Recurring schedules are idempotent and survive DO eviction/restarts.
    await this.scheduleEvery(3600, "heartbeat", {}, {
      retry: { maxAttempts: 3, baseDelayMs: 1000, maxDelayMs: 30000 }
    });
    await this.heartbeat();
  }

  async onRequest(request) {
    const url = new URL(request.url);
    if (request.method !== "GET") {
      return response({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405);
    }
    if (!url.pathname.endsWith("/status") && !url.pathname.endsWith("/executive")) {
      return response({ ok: false, error: "NOT_FOUND" }, 404);
    }
    return response({
      ok: true,
      agent: this.state,
      authority: {
        github: "NOT_CONNECTED",
        cloudflare_control_plane: "NOT_CONNECTED",
        stripe: "NOT_CONNECTED",
        production_writes: false,
        financial_execution: false,
        autonomous_deployments: false
      },
      next_phase: [
        "tenant-scoped authorization",
        "read-only GitHub and Cloudflare evidence adapters",
        "approval ledger and kill switch",
        "bounded AI reasoning with explicit model and budget",
        "sandbox-only execution and end-to-end acceptance"
      ]
    });
  }

  async heartbeat() {
    const checks = [];
    let status = "HEALTHY";
    let lastError = null;

    try {
      if (!this.env?.DB) {
        status = "DEGRADED";
        checks.push({ id: "D1_BINDING", status: "NOT_CONFIGURED" });
      } else {
        const ping = await this.env.DB.prepare("SELECT 1 AS ok").first();
        checks.push({
          id: "D1_READ_ONLY_PING",
          status: ping?.ok === 1 ? "PASS" : "FAIL"
        });

        const tableRows = await this.env.DB.prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name IN (?, ?, ?, ?) ORDER BY name"
        ).bind(...REQUIRED_TABLES).all();
        const present = new Set((tableRows.results || []).map((row) => row.name));
        const missing = REQUIRED_TABLES.filter((name) => !present.has(name));
        checks.push({
          id: "CORE_SCHEMA_PRESENCE",
          status: missing.length === 0 ? "PASS" : "WARN",
          missing
        });
        if (ping?.ok !== 1 || missing.length > 0) status = "DEGRADED";
      }
    } catch (error) {
      status = "DEGRADED";
      lastError = String(error?.message || "READ_ONLY_HEARTBEAT_FAILED").slice(0, 240);
      checks.push({ id: "D1_READ_ONLY_PING", status: "ERROR" });
    }

    const previousCount = Number(this.state?.heartbeatCount || 0);
    this.setState({
      name: "NEXUS SUPRA",
      version: 1,
      mode: "READ_ONLY_GOVERNED",
      status,
      lastHeartbeatAt: new Date().toISOString(),
      heartbeatCount: previousCount + 1,
      checks,
      lastError
    });
    return { status, checks };
  }
}
