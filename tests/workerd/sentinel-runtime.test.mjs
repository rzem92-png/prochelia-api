import { describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";

const TOKEN = env.SENTINEL_RUNTIME_TOKEN;
const EVENT_ID = () => crypto.randomUUID().replaceAll("-", "");
const CORRELATION = "sentinel-workerd-preview-test";

function runtimeFor(name) {
  const id = env.SENTINEL_RUNTIME.idFromName(name);
  return env.SENTINEL_RUNTIME.get(id);
}

function heartbeat(eventId, status = "HEALTHY") {
  return {
    event_id: eventId,
    event_type: "HEARTBEAT",
    correlation_id: CORRELATION,
    occurred_at: new Date().toISOString(),
    component: "API_PREVIEW",
    status
  };
}

async function call(stub, path, { method = "GET", token = TOKEN, body } = {}) {
  const headers = new Headers();
  if (token !== null) headers.set("authorization", "Bearer " + token);
  if (body !== undefined) headers.set("content-type", "application/json");
  const response = await stub.fetch(new Request("https://sentinel.internal" + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  }));
  return { response, payload: await response.json() };
}

describe("SENTINEL Durable Object on Cloudflare workerd", () => {
  it("authenticates health and event endpoints and fails closed for missing/invalid tokens", async () => {
    const stub = runtimeFor("auth-" + crypto.randomUUID());
    expect((await call(stub, "/internal/health", { token: null })).response.status).toBe(401);
    expect((await call(stub, "/internal/health", { token: "short" })).response.status).toBe(401);
    expect((await call(stub, "/internal/health")).response.status).toBe(200);
    expect((await call(stub, "/internal/events", {
      method: "POST", token: null, body: heartbeat(EVENT_ID())
    })).response.status).toBe(401);
  });

  it("persists events, handles exact replay and rejects conflicting event IDs", async () => {
    const id = env.SENTINEL_RUNTIME.idFromName("persistence-" + crypto.randomUUID());
    const stub = env.SENTINEL_RUNTIME.get(id);
    const item = heartbeat(EVENT_ID());
    const first = await call(stub, "/internal/events", { method: "POST", body: item });
    expect(first.response.status).toBe(201);
    expect(first.payload.duplicate).toBe(false);

    // Reacquire the stub from the same Durable Object ID to verify persisted state.
    const restartedStub = env.SENTINEL_RUNTIME.get(id);
    const exactReplay = await call(restartedStub, "/internal/events", { method: "POST", body: item });
    expect(exactReplay.response.status).toBe(200);
    expect(exactReplay.payload.duplicate).toBe(true);

    const conflict = await call(stub, "/internal/events", {
      method: "POST", body: { ...item, status: "DEGRADED" }
    });
    expect(conflict.response.status).toBe(409);
    expect(conflict.payload.error).toBe("EVENT_ID_CONFLICT");

    const health = await call(stub, "/internal/health");
    expect(health.payload.append_only).toBe(true);
    expect(health.payload.production_enabled).toBe(false);
    expect(Object.keys(health.payload).sort()).toEqual([
      "append_only", "mode", "ok", "production_enabled", "service", "totals"
    ]);
    expect(health.payload.totals.every(row =>
      Object.keys(row).sort().join(",") === "event_type,total"
    )).toBe(true);
    expect(JSON.stringify(health.payload)).not.toContain(item.event_id);
    expect(JSON.stringify(health.payload)).not.toContain("payload_sha256");
    expect(health.payload.totals.reduce((sum, row) => sum + row.total, 0)).toBe(1);
  });

  it("serializes concurrent exact retries without duplicate ledger rows or unhandled errors", async () => {
    const stub = runtimeFor("concurrent-" + crypto.randomUUID());
    const item = heartbeat(EVENT_ID());
    const results = await Promise.all(Array.from({ length: 8 }, () =>
      call(stub, "/internal/events", { method: "POST", body: item })
    ));
    expect(results.every(result => [200, 201].includes(result.response.status))).toBe(true);
    const health = await call(stub, "/internal/health");
    expect(health.payload.totals.reduce((sum, row) => sum + row.total, 0)).toBe(1);
  });

  it("rejects unknown fields, wrong content types, malformed JSON and oversized bodies", async () => {
    const stub = runtimeFor("validation-" + crypto.randomUUID());
    const unknown = await call(stub, "/internal/events", {
      method: "POST", body: { ...heartbeat(EVENT_ID()), raw_logs: "forbidden" }
    });
    expect(unknown.response.status).toBe(400);

    const wrongType = await stub.fetch(new Request("https://sentinel.internal/internal/events", {
      method: "POST",
      headers: { authorization: "Bearer " + TOKEN, "content-type": "text/plain" },
      body: "{}"
    }));
    expect(wrongType.status).toBe(415);

    const malformed = await stub.fetch(new Request("https://sentinel.internal/internal/events", {
      method: "POST",
      headers: { authorization: "Bearer " + TOKEN, "content-type": "application/json" },
      body: "{"
    }));
    expect(malformed.status).toBe(400);

    const oversized = await stub.fetch(new Request("https://sentinel.internal/internal/events", {
      method: "POST",
      headers: { authorization: "Bearer " + TOKEN, "content-type": "application/json" },
      body: JSON.stringify({ ...heartbeat(EVENT_ID()), padding: "x".repeat(9000) })
    }));
    expect(oversized.status).toBe(413);
  });

  it("accepts constrained security and audit events but exposes aggregate health only", async () => {
    const stub = runtimeFor("aggregate-" + crypto.randomUUID());
    const base = {
      correlation_id: CORRELATION,
      occurred_at: new Date().toISOString()
    };
    const finding = {
      ...base,
      event_id: EVENT_ID(),
      event_type: "SECURITY_FINDING",
      finding: {
        severity: "HIGH",
        category: "TENANT_ISOLATION",
        title: "Cross-tenant authorization check blocked",
        summary: "A synthetic Preview regression was blocked by the authorization layer.",
        evidence_refs: ["ci-run:synthetic-01"]
      }
    };
    const audit = {
      ...base,
      event_id: EVENT_ID(),
      event_type: "AUDIT_EVENT",
      details: {
        event_name: "PREVIEW_POLICY_CHECK",
        result: "PASS",
        evidence_ref: "ci-run:synthetic-02"
      }
    };
    expect((await call(stub, "/internal/events", { method: "POST", body: finding })).response.status).toBe(201);
    expect((await call(stub, "/internal/events", { method: "POST", body: audit })).response.status).toBe(201);

    const health = await call(stub, "/internal/health");
    expect(health.response.status).toBe(200);
    expect(health.payload.totals).toEqual(expect.arrayContaining([
      { event_type: "SECURITY_FINDING", total: 1 },
      { event_type: "AUDIT_EVENT", total: 1 }
    ]));
    expect(JSON.stringify(health.payload)).not.toContain(finding.finding.summary);
    expect(JSON.stringify(health.payload)).not.toContain(finding.event_id);
    expect(JSON.stringify(health.payload)).not.toContain(audit.event_id);
  });

  it("keeps the internal route surface narrow and rejects unsupported methods", async () => {
    const stub = runtimeFor("surface-" + crypto.randomUUID());
    expect((await call(stub, "/internal/unknown")).response.status).toBe(404);
    expect((await call(stub, "/internal/health", { method: "POST", body: {} })).response.status).toBe(405);
    expect((await call(stub, "/internal/events")).response.status).toBe(405);
  });

});
