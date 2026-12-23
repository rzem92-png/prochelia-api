import test from "node:test";
import assert from "node:assert/strict";
import { handleHomeServicesRoute } from "../src/home-services-routes.js";

function harness({ role = "CLIENT", userId = "client-a", firstRows = {}, allRows = [], batchChanges = [], batchError = null } = {}) {
  const calls = [];
  const batches = [];
  const DB = {
    prepare(sql) {
      const call = { sql, values: [] };
      calls.push(call);
      return {
        sql,
        values: [],
        bind(...values) { call.values = values; this.values = values; return this; },
        async first() {
          if (typeof firstRows === "function") return firstRows(call);
          for (const [needle, row] of Object.entries(firstRows)) {
            if (sql.includes(needle)) return row;
          }
          return null;
        },
        async all() { return { results: allRows }; }
      };
    },
    async batch(statements) { batches.push(statements); if (batchError) throw batchError; return statements.map((_, index) => ({ success: true, meta: { changes: batchChanges[index] ?? 1 } })); }
  };
  const env = { DB, APP_ENV: "preview", BELYBUZ_HOME_SERVICES_ENABLED: "true" };
  const resolveSession = async () => ({ user: { id: userId, role: "client" } });
  const resolveTenant = async () => ({
    ok: true,
    tenant: { id: "org-a", slug: "org-a", name: "Org A", country_code: "FR", role }
  });
  return { env, DB, calls, batches, resolveSession, resolveTenant };
}

function request(path, { method = "GET", body, headers = {} } = {}) {
  return new Request("https://api.test" + path, {
    method,
    headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

test("home-services API remains closed outside an explicitly enabled Preview environment", async () => {
  const h = harness();
  h.env.APP_ENV = "production";
  h.env.BELYBUZ_HOME_SERVICES_ENABLED = "true";
  const production = await handleHomeServicesRoute(
    request("/api/home-services/requests"),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(production.status, 503);
  assert.equal((await production.json()).error, "HOME_SERVICES_PREVIEW_DISABLED");
  assert.equal(h.calls.length, 0);

  h.env.APP_ENV = "preview";
  h.env.BELYBUZ_HOME_SERVICES_ENABLED = "false";
  const disabled = await handleHomeServicesRoute(
    request("/api/home-services/requests"),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(disabled.status, 503);
  assert.equal(h.calls.length, 0);
});

test("home-services routes reject anonymous requests before touching D1", async () => {
  const h = harness();
  h.resolveSession = async () => null;
  const response = await handleHomeServicesRoute(request("/api/home-services/requests"), h.env, h.resolveSession, h.resolveTenant);
  assert.equal(response.status, 401);
  assert.equal(h.calls.length, 0);
});

test("home-services request creation derives tenant/client from authenticated context and writes an audit event atomically", async () => {
  const created = {
    id: "request-1", organization_id: "org-a", client_user_id: "client-a",
    service_code: "CLEANING", requested_start_at: null, requested_end_at: null,
    urgency: "NORMAL", safety_review_status: "PENDING", status: "SUBMITTED"
  };
  const h = harness({ firstRows: (call) => {
    if (call.sql.includes("idempotency_key")) return null;
    if (call.sql.includes("FROM home_service_requests WHERE organization_id=? AND id=?")) return created;
    return null;
  }});
  const response = await handleHomeServicesRoute(
    request("/api/home-services/requests", { method: "POST", body: { service_code: "cleaning", idempotency_key: "request-key-0001" } }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.request.organization_id, "org-a");
  assert.equal(body.request.client_user_id, "client-a");
  assert.equal(body.request.safety_review_status, "PENDING");
  assert.equal(h.batches.length, 1);
  assert.equal(h.batches[0].length, 2);
  assert.match(h.batches[0][0].sql, /INSERT INTO home_service_requests/);
  assert.match(h.batches[0][1].sql, /INSERT INTO home_service_events/);
  assert.deepEqual(h.batches[0][0].values.slice(1, 4), ["org-a", "client-a", "CLEANING"]);
});

test("home-services request idempotency replays identical payloads and rejects key reuse", async () => {
  const existing = {
    id: "request-existing", service_code: "CLEANING", urgency: "NORMAL",
    requested_start_at: null, requested_end_at: null, status: "SUBMITTED"
  };
  const h = harness({ firstRows: (call) => call.sql.includes("idempotency_key") ? existing : null });
  const same = await handleHomeServicesRoute(
    request("/api/home-services/requests", { method: "POST", body: { service_code: "CLEANING", idempotency_key: "same-key-0001" } }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(same.status, 200);
  assert.equal((await same.json()).idempotent_replay, true);
  const changed = await handleHomeServicesRoute(
    request("/api/home-services/requests", { method: "POST", body: { service_code: "CLEANING", urgency: "HIGH", idempotency_key: "same-key-0001" } }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(changed.status, 409);
  assert.equal(h.batches.length, 0);
});

test("home-services request API rejects unknown fields and malformed time windows", async () => {
  const h = harness();
  const extra = await handleHomeServicesRoute(
    request("/api/home-services/requests", { method: "POST", body: { service_code: "CLEANING", idempotency_key: "request-key-0001", address: "plaintext address" } }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(extra.status, 400);
  const window = await handleHomeServicesRoute(
    request("/api/home-services/requests", { method: "POST", body: {
      service_code: "CLEANING", idempotency_key: "request-key-0002",
      requested_start_at: "2026-12-16T12:00:00Z", requested_end_at: "2026-12-16T11:00:00Z"
    }}),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(window.status, 400);
  assert.equal(h.batches.length, 0);
});

test("provider matching is a read-only tenant-scoped preview and requires a cleared accepted request", async () => {
  const h = harness({ role: "MANAGER", firstRows: {
    "SELECT id, service_code, status, safety_review_status": {
      id: "request-1", service_code: "CLEANING", status: "ACCEPTED", safety_review_status: "CLEARED"
    }
  }});
  const response = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/candidates"),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.matching_mode, "TENANT_AND_VERIFIED_SCOPE_ONLY");
  assert.equal(body.total, 0);
  assert.match(h.calls[1].sql, /ROW_NUMBER\(\) OVER/);
  assert.match(h.calls[1].sql, /check_type='INSURANCE'/);
  assert.match(h.calls[1].sql, /check_type='IDENTITY'/);
  assert.match(h.calls[1].sql, /check_type='RIGHT_TO_WORK'/);
  assert.match(h.calls[1].sql, /m.organization_id=\?/);
  assert.equal(h.batches.length, 0);

  const client = harness({ role: "CLIENT" });
  const denied = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/candidates"),
    client.env, client.resolveSession, client.resolveTenant
  );
  assert.equal(denied.status, 403);
  assert.equal(client.calls.length, 0);
});

test("provider matching is blocked until the customer has accepted the quote", async () => {
  const h = harness({ role: "MANAGER", firstRows: {
    "SELECT id, service_code, status, safety_review_status": {
      id: "request-1", service_code: "CLEANING", status: "QUOTED", safety_review_status: "CLEARED"
    }
  }});
  const response = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/candidates"),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 409);
  assert.equal(h.calls.length, 1);
  assert.equal(h.batches.length, 0);
});

test("only tenant managers can record the human safety review", async () => {
  const manager = harness({ role: "MANAGER", userId: "manager-a", firstRows: {
    "SELECT id,safety_review_status": { id: "request-1", safety_review_status: "PENDING" }
  }});
  const allowed = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/safety-review", { method: "POST", body: { decision: "CLEARED" } }),
    manager.env, manager.resolveSession, manager.resolveTenant
  );
  assert.equal(allowed.status, 200);
  assert.equal(manager.batches.length, 1);
  assert.match(manager.batches[0][0].sql, /safety_reviewed_by_user_id/);
  assert.match(manager.batches[0][0].sql, /transition_token=\?/);
  assert.match(manager.batches[0][1].sql, /INSERT INTO home_service_events[\s\S]*SELECT[\s\S]*transition_token=\?/);
  assert.equal(manager.batches[0][0].values[2], manager.batches[0][1].values[8]);

  const client = harness({ role: "CLIENT" });
  const denied = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/safety-review", { method: "POST", body: { decision: "CLEARED" } }),
    client.env, client.resolveSession, client.resolveTenant
  );
  assert.equal(denied.status, 403);
  assert.equal(client.calls.length, 0);
});

test("quote acceptance is restricted to the client attached to that tenant request", async () => {
  const h = harness({ role: "CLIENT", userId: "client-a", firstRows: {
    "JOIN home_service_requests": {
      id: "quote-1", request_id: "request-1", status: "ISSUED",
      client_user_id: "different-client", request_status: "QUOTED", safety_review_status: "CLEARED"
    }
  }});
  const response = await handleHomeServicesRoute(
    request("/api/home-services/quotes/quote-1/accept", { method: "POST", body: {} }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 403);
  assert.equal(h.batches.length, 0);
});

test("unknown home-services API routes fail closed", async () => {
  const h = harness();
  const response = await handleHomeServicesRoute(
    request("/api/home-services/payments/live"),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 404);
});


test("concurrent safety transition with a lost conditional update cannot append a false audit event", async () => {
  const h = harness({
    role: "MANAGER",
    firstRows: { "SELECT id,safety_review_status": { id: "request-1", safety_review_status: "PENDING" } },
    batchChanges: [0, 0]
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/safety-review", { method: "POST", body: { decision: "CLEARED" } }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 409);
  assert.match(h.batches[0][1].sql, /WHERE EXISTS/);
  assert.match(h.batches[0][1].sql, /transition_token=\?/);
});

test("qualification and quote transitions use a unique token to guard their audit event", async () => {
  const h = harness({
    role: "MANAGER",
    firstRows: (call) => {
      if (call.sql.includes("SELECT id,status,safety_review_status")) return {
        id: "request-1", status: "SUBMITTED", safety_review_status: "CLEARED"
      };
      return null;
    }
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/qualify", { method: "POST" }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 200);
  assert.match(h.batches[0][0].sql, /transition_token=\?/);
  assert.match(h.batches[0][1].sql, /WHERE EXISTS/);
});


test("manager can propose only an eligible provider for an accepted tenant request", async () => {
  const assignment = { id: "assignment-1", status: "PROPOSED", provider_user_id: "provider-a", proposed_at: "2026-12-23T12:00:00Z" };
  const h = harness({
    role: "MANAGER",
    userId: "manager-a",
    allRows: [{ user_id: "provider-a" }],
    firstRows: (call) => {
      if (call.sql.includes("service_code") && call.sql.includes("FROM home_service_requests") && call.sql.includes("safety_review_status")) {
        return { id: "request-1", service_code: "CLEANING", status: "ACCEPTED", safety_review_status: "CLEARED" };
      }
      if (call.sql.includes("SELECT id FROM home_service_quotes")) return { id: "quote-1" };
      if (call.sql.includes("SELECT id,status,provider_user_id,proposed_at")) return assignment;
      return null;
    }
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/assignments", {
      method: "POST", body: { provider_user_id: "provider-a" }
    }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 201);
  assert.equal((await response.json()).assignment.id, "assignment-1");
  assert.match(h.batches[0][0].sql, /INSERT INTO home_service_assignments/);
  assert.match(h.batches[0][1].sql, /INSERT INTO home_service_events/);
});

test("manager cannot propose a provider outside the verified candidate set", async () => {
  const h = harness({
    role: "MANAGER",
    allRows: [],
    firstRows: (call) => {
      if (call.sql.includes("service_code") && call.sql.includes("FROM home_service_requests") && call.sql.includes("safety_review_status")) {
        return { id: "request-1", service_code: "CLEANING", status: "ACCEPTED", safety_review_status: "CLEARED" };
      }
      if (call.sql.includes("SELECT id FROM home_service_quotes")) return { id: "quote-1" };
      return null;
    }
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/assignments", {
      method: "POST", body: { provider_user_id: "provider-not-eligible" }
    }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "PROVIDER_NOT_ELIGIBLE");
  assert.equal(h.batches.length, 0);
});

test("only the assigned provider can accept an assignment and the decision event is token-guarded", async () => {
  const h = harness({
    role: "INTERVENANT",
    userId: "provider-a",
    firstRows: (call) => call.sql.includes("SELECT id,request_id,status FROM home_service_assignments")
      ? { id: "assignment-1", request_id: "request-1", status: "PROPOSED" }
      : null
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/assignments/assignment-1/accept", { method: "POST", body: {} }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 200);
  assert.match(h.batches[0][0].sql, /transition_token=\?/);
  assert.match(h.batches[0][1].sql, /INSERT INTO home_service_events[\s\S]*WHERE EXISTS/);
  assert.equal(h.batches[0][0].values[2], h.batches[0][1].values[9]);
});

test("provider cannot accept an assignment belonging to another user", async () => {
  const h = harness({ role: "INTERVENANT", userId: "provider-b", firstRows: {} });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/assignments/assignment-1/accept", { method: "POST", body: {} }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 404);
  assert.equal(h.batches.length, 0);
});


test("tenant managers can list every request in their own organization", async () => {
  const h = harness({
    role: "MANAGER",
    userId: "manager-a",
    allRows: [{ id: "request-1", service_code: "CLEANING", status: "SUBMITTED" }]
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/requests"),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).requests.length, 1);
  assert.match(h.calls[0].sql, /WHERE r\.organization_id=\?/);
  assert.doesNotMatch(h.calls[0].sql, /client_user_id=\?/);
});


test("transient D1 lock during a safety transition returns a conflict instead of HTTP 500", async () => {
  const h = harness({
    role: "MANAGER",
    firstRows: { "SELECT id,safety_review_status": { id: "request-1", safety_review_status: "PENDING" } },
    batchError: new Error("SQLITE_BUSY: database is locked")
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/safety-review", { method: "POST", body: { decision: "CLEARED" } }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "SAFETY_REVIEW_ALREADY_FINAL");
});
