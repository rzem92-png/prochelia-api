import test from "node:test";
import assert from "node:assert/strict";
import { handleHomeServicesRoute } from "../src/home-services-routes.js";

function harness({ role = "CLIENT", userId = "client-a", organizationId = "org-a", firstRows = {}, allRows = [], batchResults = null, batchImpl = null } = {}) {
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
        async all() { return { results: typeof allRows === "function" ? allRows(call) : allRows }; },
        async run() { return { meta: { changes: 1 } }; }
      };
    },
    async batch(statements) { batches.push(statements); return batchImpl ? batchImpl(statements) : batchResults || statements.map(() => ({ meta: { changes: 1 } })); }
  };
  const env = { DB };
  const resolveSession = async () => ({ user: { id: userId, role: "client" } });
  const resolveTenant = async () => ({
    ok: true,
    tenant: { id: organizationId, slug: organizationId, name: organizationId, country_code: "FR", role }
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

test("manager can list only future open slots of a currently eligible provider within the request window", async () => {
  const slot = { id: "slot-eligible", service_code: "CLEANING", starts_at: "2027-01-10T09:00:00Z", ends_at: "2027-01-10T11:00:00Z", status: "OPEN" };
  const h = harness({ role: "MANAGER", allRows: (call) => call.sql.includes("FROM ranked_checks")
    ? [{ user_id: "provider-a" }]
    : call.sql.includes("FROM home_service_availability_slots") ? [slot] : [], firstRows: (call) => {
    if (call.sql.includes("SELECT id, service_code, status, safety_review_status")) return { id: "request-1", service_code: "CLEANING", status: "ACCEPTED", safety_review_status: "CLEARED" };
    if (call.sql.includes("SELECT requested_start_at,requested_end_at,service_code")) return { requested_start_at: "2027-01-10T10:00:00+02:00", requested_end_at: "2027-01-10T11:00:00+02:00", service_code: "CLEANING" };
    return null;
  }});
  const response = await handleHomeServicesRoute(request("/api/home-services/requests/request-1/providers/provider-a/availability"), h.env, h.resolveSession, h.resolveTenant);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.total, 1);
  assert.equal(body.slots[0].id, "slot-eligible");
  const query = h.calls.find((call) => call.sql.includes("FROM home_service_availability_slots"));
  assert.ok(query);
  assert.match(query.sql, /organization_id=\?/);
  assert.match(query.sql, /provider_user_id=\?/);
  assert.match(query.sql, /status='OPEN'/);
  assert.match(query.sql, /julianday\(starts_at\)>julianday\('now'\)/);
  assert.match(query.sql, /julianday\(ends_at\)>julianday\(\?\)/);
  assert.match(query.sql, /julianday\(starts_at\)<julianday\(\?\)/);
  assert.deepEqual(query.values, ["org-a", "provider-a", "CLEANING", "2027-01-10T10:00:00+02:00", "2027-01-10T11:00:00+02:00"]);
});

test("manager availability lookup refuses providers who fail current eligibility", async () => {
  const h = harness({ role: "MANAGER", firstRows: { "SELECT id, service_code, status, safety_review_status": { id: "request-1", service_code: "CLEANING", status: "ACCEPTED", safety_review_status: "CLEARED" } } });
  const response = await handleHomeServicesRoute(request("/api/home-services/requests/request-1/providers/provider-unverified/availability"), h.env, h.resolveSession, h.resolveTenant);
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "PROVIDER_NOT_ELIGIBLE");
  assert.equal(h.calls.some((call) => call.sql.includes("FROM home_service_availability_slots")), false);
});

test("clients cannot inspect provider availability through manager route", async () => {
  const h = harness({ role: "CLIENT" });
  const response = await handleHomeServicesRoute(request("/api/home-services/requests/request-1/providers/provider-a/availability"), h.env, h.resolveSession, h.resolveTenant);
  assert.equal(response.status, 403);
  assert.equal(h.calls.length, 0);
});

test("intervenants only see requests with a current proposed or accepted assignment", async () => {
  const h = harness({ role: "INTERVENANT", userId: "provider-a" });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/requests"), h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 200);
  const query = h.calls.find((call) => call.sql.includes("home_service_assignments"));
  assert.ok(query);
  assert.match(query.sql, /a\.status IN \('PROPOSED','ACCEPTED'\)/);
  assert.deepEqual(query.values, ["org-a", "provider-a"]);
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

test("home-services request idempotency rejects conflicting header/body keys and malformed keys", async () => {
  const cases = [
    {
      headers: { "idempotency-key": "header-key-0001" },
      body: { service_code: "CLEANING", idempotency_key: "body-key-0001" },
      error: "IDEMPOTENCY_KEY_MISMATCH"
    },
    {
      headers: { "idempotency-key": "bad key 0001" },
      body: { service_code: "CLEANING" },
      error: "IDEMPOTENCY_KEY_INVALID"
    },
    {
      headers: { "idempotency-key": "x".repeat(201) },
      body: { service_code: "CLEANING" },
      error: "IDEMPOTENCY_KEY_INVALID"
    }
  ];
  for (const item of cases) {
    const h = harness();
    const response = await handleHomeServicesRoute(
      request("/api/home-services/requests", { method: "POST", headers: item.headers, body: item.body }),
      h.env, h.resolveSession, h.resolveTenant
    );
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, item.error);
    assert.equal(h.batches.length, 0);
    assert.equal(h.calls.length, 0);
  }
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
  assert.equal((h.calls[1].sql.match(/julianday\(c\.checked_at\)<=julianday\('now'\)/g)||[]).length,4);
  assert.equal((h.calls[1].sql.match(/julianday\(c\.expires_at\)>julianday\('now'\)/g)||[]).length,4);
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


test("manager schedules a visit only from an accepted assignment and its booked slot", async () => {
  const h = harness({ role: "MANAGER", userId: "manager-a", firstRows: (call) => {
    if (call.sql.includes("JOIN home_service_availability_slots")) return {
      id: "assignment-1", request_id: "request-1", provider_user_id: "provider-a", client_user_id: "client-a",
      status: "ACCEPTED", availability_slot_id: "slot-1", request_status: "ACCEPTED",
      starts_at: "2027-01-10T09:00:00Z", ends_at: "2027-01-10T11:00:00Z", slot_status: "BOOKED"
    };
    if (call.sql.includes("FROM home_service_visits WHERE organization_id=? AND assignment_id=?")) return null;
    if (call.sql.includes("FROM home_service_visits WHERE organization_id=? AND id=?")) return {
      id: "visit-1", status: "SCHEDULED", scheduled_start_at: "2027-01-10T09:00:00Z",
      scheduled_end_at: "2027-01-10T11:00:00Z"
    };
    return null;
  }});
  const response = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/visits", { method: "POST", body: { assignment_id: "assignment-1" } }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 201);
  assert.equal((await response.json()).visit.status, "SCHEDULED");
  assert.match(h.batches[0][0].sql, /INSERT INTO home_service_visits/);
  assert.match(h.batches[0][1].sql, /INSERT INTO home_service_events/);
  assert.equal(h.batches[0][1].values[4], "VISIT_SCHEDULED");
  assert.match(h.batches[0][0].sql, /a\.status='ACCEPTED'/);
  assert.match(h.batches[0][0].sql, /s\.status='BOOKED'/);
  assert.match(h.batches[0][0].sql, /r\.status='ACCEPTED'/);
  assert.match(h.batches[0][1].sql, /WHERE changes\(\)=1/);
  assert.match(h.batches[0][2].sql, /AND changes\(\)=1/);
  assert.match(h.batches[0][3].sql, /AND changes\(\)=1/);
  assert.match(h.batches[0][2].sql, /AND changes\(\)=1/);
  assert.match(h.batches[0][3].sql, /AND changes\(\)=1/);
});


test("repeated visit scheduling returns the existing visit after request state advanced", async () => {
  const h = harness({ role: "MANAGER", firstRows: (call) => {
    if (call.sql.includes("JOIN home_service_availability_slots")) return {
      id: "assignment-1", request_id: "request-1", provider_user_id: "provider-a",
      status: "ACCEPTED", availability_slot_id: "slot-1", request_status: "SCHEDULED",
      starts_at: "2027-01-10T09:00:00Z", ends_at: "2027-01-10T11:00:00Z", slot_status: "BOOKED"
    };
    if (call.sql.includes("FROM home_service_visits WHERE organization_id=? AND assignment_id=?")) return {
      id: "visit-1", status: "SCHEDULED", scheduled_start_at: "2027-01-10T09:00:00Z",
      scheduled_end_at: "2027-01-10T11:00:00Z"
    };
    return null;
  }});
  const response = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/visits", { method: "POST", body: { assignment_id: "assignment-1" } }),
    h.env, h.resolveSession, h.resolveTenant
  );
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.idempotent_replay, true);
  assert.equal(body.visit.id, "visit-1");
  assert.equal(h.batches.length, 0);
});

test("visit scheduling refuses a proposed assignment or an unbooked slot", async () => {
  const h = harness({ role: "MANAGER", firstRows: {
    "JOIN home_service_availability_slots": {
      id: "assignment-1", request_id: "request-1", status: "PROPOSED", slot_status: "HELD"
    }
  }});
  const response = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/visits", { method: "POST", body: { assignment_id: "assignment-1" } }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "ACCEPTED_BOOKED_ASSIGNMENT_REQUIRED");
  assert.equal(h.batches.length, 0);
});

test("only the assigned provider can advance a visit through its lifecycle", async () => {
  const visit = { id: "visit-1", request_id: "request-1", assignment_id: "assignment-1",
    status: "SCHEDULED", provider_user_id: "provider-a", request_status: "SCHEDULED" };
  const wrong = harness({ role: "INTERVENANT", userId: "provider-b",
    firstRows: (call) => call.sql.includes("FROM home_service_visits v") ? visit : null });
  const denied = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/status", { method: "POST", headers: { "idempotency-key": "visit-transition-wrong-001" }, body: { status: "PROVIDER_ON_SITE" } }),
    wrong.env, wrong.resolveSession, wrong.resolveTenant
  );
  assert.equal(denied.status, 403);
  assert.equal(wrong.batches.length, 0);

  const provider = harness({ role: "INTERVENANT", userId: "provider-a", firstRows: (call) => {
    if (call.sql.includes("FROM home_service_visits v")) return visit;
    if (call.sql.includes("SELECT id,status,started_at,completed_at")) return {
      id: "visit-1", status: "PROVIDER_ON_SITE", started_at: "2027-01-10 09:00:00"
    };
    return null;
  }});
  const allowed = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/status", { method: "POST", headers: { "idempotency-key": "visit-transition-valid-001" }, body: { status: "PROVIDER_ON_SITE" } }),
    provider.env, provider.resolveSession, provider.resolveTenant
  );
  assert.equal(allowed.status, 200);
  assert.match(provider.batches[0][0].sql, /started_at=COALESCE/);
  assert.match(provider.batches[0][2].sql, /INSERT INTO home_service_events/);
  assert.match(provider.batches[0][2].sql, /changes\(\)=1 AND EXISTS/);
  assert.equal(provider.batches[0][2].values[8], "PROVIDER_ON_SITE");
  assert.match(provider.batches[0][3].sql, /INSERT INTO notification_outbox/);
  assert.match(provider.batches[0][3].sql, /changes\(\)=1/);
  assert.equal(provider.batches[0][3].values[2], "HOME_SERVICE_VISIT_STATUS_UPDATED");
});

test("a concurrent losing visit transition returns 409 and emits no success response", async () => {
  const visit = { id: "visit-1", request_id: "request-1", assignment_id: "assignment-1",
    status: "SCHEDULED", provider_user_id: "provider-a", request_status: "SCHEDULED" };
  const losing = harness({
    role: "INTERVENANT",
    userId: "provider-a",
    firstRows: (call) => call.sql.includes("FROM home_service_visits v") ? visit : null,
    batchResults: [
      { meta: { changes: 0 } },
      { meta: { changes: 0 } },
      { meta: { changes: 0 } }
    ]
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/status", { method: "POST", headers: { "idempotency-key": "visit-transition-loser-001" }, body: { status: "PROVIDER_ON_SITE" } }),
    losing.env, losing.resolveSession, losing.resolveTenant
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "VISIT_STATE_CONFLICT");
  assert.equal(losing.batches.length, 1);
  assert.match(losing.batches[0][2].sql, /changes\(\)=1/);
  assert.equal(losing.calls.some((call) => call.sql.includes("SELECT id,status,started_at,completed_at")), false);
});

test("visit lifecycle rejects skipped or repeated transitions", async () => {
  const h = harness({ role: "INTERVENANT", userId: "provider-a", firstRows: {
    "FROM home_service_visits v": { id: "visit-1", request_id: "request-1", assignment_id: "assignment-1",
      status: "SCHEDULED", provider_user_id: "provider-a" }
  }});
  const response = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/status", { method: "POST", headers: { "idempotency-key": "visit-transition-invalid-001" }, body: { status: "COMPLETED" } }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "VISIT_STATUS_TRANSITION_INVALID");
  assert.equal(h.batches.length, 0);
});



test("manager cannot label a visit as no-show after provider arrival", async () => {
  const h = harness({ role: "MANAGER", userId: "manager-a", firstRows: {
    "FROM home_service_visits v": { id: "visit-1", request_id: "request-1", assignment_id: "assignment-1",
      status: "PROVIDER_ON_SITE", provider_user_id: "provider-a" }
  }});
  const response = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/status", { method: "POST", headers: { "idempotency-key": "visit-transition-noshow-001" }, body: { status: "NO_SHOW" } }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "VISIT_STATUS_TRANSITION_INVALID");
  assert.equal(h.batches.length, 0);
});

test("client visit history is limited to the authenticated request owner", async () => {
  const owner = harness({ role: "CLIENT", userId: "client-a",
    firstRows: (call) => call.sql.includes("client_user_id")
      ? { id: "request-1", client_user_id: "client-a" } : null,
    allRows: [{ id: "visit-1", status: "SCHEDULED" }]
  });
  const allowed = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/visits"),
    owner.env, owner.resolveSession, owner.resolveTenant
  );
  assert.equal(allowed.status, 200);
  assert.equal((await allowed.json()).total, 1);
  const query = owner.calls.find((call) => call.sql.includes("FROM home_service_visits v"));
  assert.match(query.sql, /v\.organization_id=\?/);
  assert.deepEqual(query.values, ["org-a", "request-1"]);

  const other = harness({ role: "CLIENT", userId: "client-b",
    firstRows: { "client_user_id": { id: "request-1", client_user_id: "client-a" } }
  });
  const denied = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/visits"),
    other.env, other.resolveSession, other.resolveTenant
  );
  assert.equal(denied.status, 404);
  assert.equal(other.calls.length, 1);
});

test("provider visit history is scoped to the provider's own assignment", async () => {
  const h = harness({ role: "INTERVENANT", userId: "provider-a",
    firstRows: { "client_user_id": { id: "request-1", client_user_id: "client-a", assigned_to_actor: 1 } }
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/visits"),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 200);
  const query = h.calls.find((call) => call.sql.includes("FROM home_service_visits v"));
  assert.match(query.sql, /a\.provider_user_id=\?/);
  assert.deepEqual(query.values, ["org-a", "request-1", "provider-a"]);
});


test("only managers can inspect tenant assignment state before scheduling a visit", async () => {
  const manager = harness({ role: "MANAGER", allRows: [{ id: "assignment-1", status: "ACCEPTED", provider_user_id: "provider-a" }] });
  const allowed = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/assignments"),
    manager.env, manager.resolveSession, manager.resolveTenant
  );
  assert.equal(allowed.status, 200);
  assert.equal((await allowed.json()).assignments[0].id, "assignment-1");
  const query = manager.calls[0];
  assert.match(query.sql, /organization_id=\?/);
  assert.match(query.sql, /request_id=\?/);
  assert.deepEqual(query.values, ["org-a", "request-1"]);

  const client = harness({ role: "CLIENT" });
  const denied = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/assignments"),
    client.env, client.resolveSession, client.resolveTenant
  );
  assert.equal(denied.status, 403);
  assert.equal(client.calls.length, 0);
});


test("only the request client can grant or revoke append-only visual evidence consent", async () => {
  const visit = { id: "visit-1", organization_id: "org-a", request_id: "request-1",
    assignment_id: "assignment-1", status: "IN_PROGRESS", provider_user_id: "provider-a", client_user_id: "client-a" };
  const client = harness({ role: "CLIENT", userId: "client-a",
    firstRows: (call) => call.sql.includes("SELECT v.id,v.organization_id") ? visit : null
  });
  const granted = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/evidence-consent", { method: "POST", body: { action: "GRANTED" } }),
    client.env, client.resolveSession, client.resolveTenant
  );
  assert.equal(granted.status, 201);
  assert.match(client.batches[0][0].sql, /INSERT INTO home_service_visit_evidence_consents/);
  assert.equal(client.batches[0][1].values[4], "VISUAL_EVIDENCE_CONSENT_GRANTED");

  const provider = harness({ role: "INTERVENANT", userId: "provider-a",
    firstRows: (call) => call.sql.includes("SELECT v.id,v.organization_id") ? visit : null
  });
  const denied = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/evidence-consent", { method: "POST", body: { action: "GRANTED" } }),
    provider.env, provider.resolveSession, provider.resolveTenant
  );
  assert.equal(denied.status, 403);
  assert.equal(provider.batches.length, 0);
});

test("provider photo evidence uploads only to private R2 after current client consent", async () => {
  const visit = { id: "visit-1", organization_id: "org-a", request_id: "request-1",
    assignment_id: "assignment-1", status: "IN_PROGRESS", provider_user_id: "provider-a", client_user_id: "client-a" };
  const h = harness({ role: "INTERVENANT", userId: "provider-a",
    firstRows: (call) => {
      if (call.sql.includes("SELECT v.id,v.organization_id")) return visit;
      if (call.sql.includes("FROM home_service_visit_evidence_consents")) return {
        id: "consent-1", action: "GRANTED", created_at: "2026-12-16 08:00:00"
      };
      return null;
    }
  });
  const puts = [];
  const deletes = [];
  h.env.HOME_SERVICE_EVIDENCE_BUCKET = {
    async put(key, bytes, options) { puts.push({ key, bytes: [...bytes], options }); },
    async delete(key) { deletes.push(key); }
  };
  const png = new Uint8Array([137,80,78,71,13,10,26,10]);
  const response = await handleHomeServicesRoute(
    new Request("https://api.test/api/home-services/visits/visit-1/evidence", {
      method: "POST", headers: { "content-type": "image/png", "x-evidence-type": "AFTER" }, body: png
    }), h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 201);
  assert.equal(puts.length, 1);
  assert.match(puts[0].key, /^home-services\/evidence\/[0-9a-f-]{36}$/);
  assert.equal(puts[0].options.httpMetadata.cacheControl, "private, no-store");
  assert.equal(puts[0].options.customMetadata.visitId, "visit-1");
  assert.match(h.batches[0][0].sql, /INSERT INTO home_service_evidence/);
  assert.match(h.batches[0][0].sql, /WHERE EXISTS/);
  assert.deepEqual(deletes, []);
});

test("photo evidence fails closed when consent is absent or has been revoked", async () => {
  const visit = { id: "visit-1", organization_id: "org-a", request_id: "request-1",
    assignment_id: "assignment-1", status: "IN_PROGRESS", provider_user_id: "provider-a", client_user_id: "client-a" };
  const h = harness({ role: "INTERVENANT", userId: "provider-a",
    firstRows: (call) => call.sql.includes("SELECT v.id,v.organization_id") ? visit : { id: "consent-2", action: "REVOKED" }
  });
  let putCount = 0;
  h.env.HOME_SERVICE_EVIDENCE_BUCKET = { async put() { putCount++; }, async delete() {} };
  const response = await handleHomeServicesRoute(
    new Request("https://api.test/api/home-services/visits/visit-1/evidence", {
      method: "POST", headers: { "content-type": "image/png", "x-evidence-type": "BEFORE" },
      body: new Uint8Array([137,80,78,71,13,10,26,10])
    }), h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "VISUAL_EVIDENCE_CONSENT_REQUIRED");
  assert.equal(putCount, 0);
});

test("visit evidence download conceals files from unrelated tenant actors", async () => {
  const h = harness({ role: "INTERVENANT", userId: "provider-b" });
  h.DB.prepare = (sql) => ({
    bind() { return this; },
    async first() { return { id: "evidence-1", provider_user_id: "provider-a", client_user_id: "client-a",
      evidence_type: "AFTER", visit_id: "visit-1", object_key: "home-services/evidence/private",
      content_type: "image/png" }; }
  });
  let getCount = 0;
  h.env.HOME_SERVICE_EVIDENCE_BUCKET = { async get() { getCount++; return null; } };
  const response = await handleHomeServicesRoute(
    request("/api/home-services/evidence/evidence-1/content"),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 404);
  assert.equal(getCount, 0);
});


test("AFTER photo evidence is rejected until the visit has started", async () => {
  const h = harness({ role: "INTERVENANT", userId: "provider-a",
    firstRows: (call) => call.sql.includes("SELECT v.id,v.organization_id")
      ? { id: "visit-1", organization_id: "org-a", request_id: "request-1", assignment_id: "assignment-1",
          status: "SCHEDULED", provider_user_id: "provider-a", client_user_id: "client-a" }
      : { id: "consent-1", action: "GRANTED", created_at: "2026-12-16 08:00:00" }
  });
  let putCount = 0;
  h.env.HOME_SERVICE_EVIDENCE_BUCKET = { async put() { putCount++; }, async delete() {} };
  const response = await handleHomeServicesRoute(
    new Request("https://api.test/api/home-services/visits/visit-1/evidence", {
      method: "POST", headers: { "content-type": "image/png", "x-evidence-type": "AFTER" },
      body: new Uint8Array([137,80,78,71,13,10,26,10])
    }), h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "AFTER_EVIDENCE_NOT_READY");
  assert.equal(putCount, 0);
});

test("R2 evidence object is deleted if the D1 evidence and audit batch fails", async () => {
  const h = harness({ role: "INTERVENANT", userId: "provider-a",
    firstRows: (call) => call.sql.includes("SELECT v.id,v.organization_id")
      ? { id: "visit-1", organization_id: "org-a", request_id: "request-1", assignment_id: "assignment-1",
          status: "IN_PROGRESS", provider_user_id: "provider-a", client_user_id: "client-a" }
      : { id: "consent-1", action: "GRANTED", created_at: "2026-12-16 08:00:00" }
  });
  const deleted = [];
  h.env.HOME_SERVICE_EVIDENCE_BUCKET = { async put() {}, async delete(key) { deleted.push(key); } };
  h.DB.batch = async () => { throw new Error("D1 unavailable"); };
  const response = await handleHomeServicesRoute(
    new Request("https://api.test/api/home-services/visits/visit-1/evidence", {
      method: "POST", headers: { "content-type": "image/png", "x-evidence-type": "AFTER" },
      body: new Uint8Array([137,80,78,71,13,10,26,10])
    }), h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 503);
  assert.equal(deleted.length, 1);
  assert.match(deleted[0], /^home-services\/evidence\//);
});


test("authorized client downloads only a matching private evidence object", async () => {
  const h = harness({ role: "CLIENT", userId: "client-a" });
  h.DB.prepare = () => ({
    bind() { return this; },
    async first() { return { id: "evidence-1", visit_id: "visit-1", request_id: "request-1",
      object_key: "home-services/evidence/private", content_type: "image/png", evidence_type: "AFTER",
      provider_user_id: "provider-a", client_user_id: "client-a", sha256: "abc123" }; }
  });
  h.env.HOME_SERVICE_EVIDENCE_BUCKET = { async get() {
    return { body: new Blob(["png"]).stream(), customMetadata: {
      organizationId: "org-a", requestId: "request-1", visitId: "visit-1", evidenceId: "evidence-1", sha256: "abc123"
    } };
  } };
  const response = await handleHomeServicesRoute(
    request("/api/home-services/evidence/evidence-1/content"),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store, max-age=0");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(await response.text(), "png");
});

test("evidence download rejects an R2 object whose tenant metadata does not match D1", async () => {
  const h = harness({ role: "CLIENT", userId: "client-a" });
  h.DB.prepare = () => ({
    bind() { return this; },
    async first() { return { id: "evidence-1", visit_id: "visit-1", request_id: "request-1",
      object_key: "home-services/evidence/private", content_type: "image/png", evidence_type: "AFTER",
      provider_user_id: "provider-a", client_user_id: "client-a", sha256: "abc123" }; }
  });
  h.env.HOME_SERVICE_EVIDENCE_BUCKET = { async get() {
    return { body: new Blob(["png"]).stream(), customMetadata: {
      organizationId: "org-b", visitId: "visit-1", evidenceId: "evidence-1", sha256: "abc123"
    } };
  } };
  const response = await handleHomeServicesRoute(
    request("/api/home-services/evidence/evidence-1/content"),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "EVIDENCE_OBJECT_INTEGRITY_MISMATCH");
});


test("client and assigned provider can read the latest append-only evidence consent state", async () => {
  const visit = { id: "visit-1", organization_id: "org-a", request_id: "request-1",
    assignment_id: "assignment-1", status: "IN_PROGRESS", provider_user_id: "provider-a", client_user_id: "client-a" };
  const client = harness({ role: "CLIENT", userId: "client-a", firstRows: (call) => {
    if (call.sql.includes("SELECT v.id,v.organization_id")) return visit;
    if (call.sql.includes("FROM home_service_visit_evidence_consents")) return { action: "REVOKED", created_at: "2026-12-16 08:15:00" };
    return null;
  }});
  const response = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/evidence-consent"),
    client.env, client.resolveSession, client.resolveTenant
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).consent.status, "REVOKED");
  const consentQuery = client.calls.find((call) => call.sql.includes("FROM home_service_visit_evidence_consents"));
  assert.match(consentQuery.sql, /ORDER BY rowid DESC/);
});


test("request owner opens a tenant-scoped dispute and request state is changed atomically", async () => {
  const h = harness({ role: "CLIENT", userId: "client-a", firstRows: (call) => {
    if (call.sql.includes("SELECT r.id,r.status")) return {
      id: "request-1", status: "COMPLETED", client_user_id: "client-a", assigned_to_actor: 0, assigned_provider_user_id: "provider-a"
    };
    if (call.sql.includes("SELECT id,category,status,created_at,updated_at FROM home_service_disputes")) {
      return { id: "dispute-1", category: "QUALITY", status: "OPEN" };
    }
    return null;
  }});
  const response = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/disputes", { method: "POST", body: { category: "QUALITY" } }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 201);
  assert.equal((await response.json()).dispute.status, "OPEN");
  assert.match(h.batches[0][0].sql, /INSERT INTO home_service_disputes/);
  assert.match(h.batches[0][1].sql, /UPDATE home_service_requests SET status='DISPUTED'/);
  assert.match(h.batches[0][2].sql, /changes\(\)=1/);
  assert.equal(h.batches[0][2].values[4], "DISPUTE_OPENED");
  assert.match(h.batches[0][3].sql, /INSERT INTO notification_outbox/);
  assert.equal(h.batches[0][3].values[1], "provider-a");
  assert.equal(h.batches[0][3].values[2], "HOME_SERVICE_DISPUTE_OPENED");
  assert.match(h.batches[0][3].sql, /AND changes\(\)=1/);
});

test("unrelated provider and manager cannot open a participant dispute", async () => {
  const provider = harness({ role: "INTERVENANT", userId: "provider-b",
    firstRows: { "SELECT r.id,r.status": {
      id: "request-1", status: "ACCEPTED", client_user_id: "client-a", assigned_to_actor: 0
    } }
  });
  const deniedProvider = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/disputes", { method: "POST", body: { category: "SAFETY" } }),
    provider.env, provider.resolveSession, provider.resolveTenant
  );
  assert.equal(deniedProvider.status, 404);
  assert.equal(provider.batches.length, 0);

  const manager = harness({ role: "MANAGER", userId: "manager-a" });
  const deniedManager = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/disputes", { method: "POST", body: { category: "OTHER" } }),
    manager.env, manager.resolveSession, manager.resolveTenant
  );
  assert.equal(deniedManager.status, 403);
  assert.equal(manager.calls.length, 0);
});

test("only managers advance dispute status through the allowed lifecycle", async () => {
  const h = harness({ role: "MANAGER", userId: "manager-a", firstRows: (call) => {
    if (call.sql.includes("SELECT id,request_id,opened_by_user_id,status FROM home_service_disputes")) {
      return { id: "dispute-1", request_id: "request-1", opened_by_user_id: "client-a", status: "OPEN" };
    }
    if (call.sql.includes("SELECT id,category,status,created_at,updated_at FROM home_service_disputes")) {
      return { id: "dispute-1", category: "QUALITY", status: "INVESTIGATING" };
    }
    return null;
  }});
  const response = await handleHomeServicesRoute(
    request("/api/home-services/disputes/dispute-1/status", { method: "POST", body: { status: "INVESTIGATING" } }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).dispute.status, "INVESTIGATING");
  assert.match(h.batches[0][0].sql, /WHERE organization_id=\? AND id=\? AND status=\?/);
  assert.equal(h.batches[0][1].values[4], "DISPUTE_INVESTIGATING");
  assert.match(h.batches[0][2].sql, /INSERT INTO notification_outbox/);
  assert.equal(h.batches[0][2].values[2], "HOME_SERVICE_DISPUTE_STATUS_UPDATED");
  assert.match(h.batches[0][2].sql, /AND changes\(\)=1/);

  const client = harness({ role: "CLIENT", userId: "client-a" });
  const denied = await handleHomeServicesRoute(
    request("/api/home-services/disputes/dispute-1/status", { method: "POST", body: { status: "CLOSED" } }),
    client.env, client.resolveSession, client.resolveTenant
  );
  assert.equal(denied.status, 403);
  assert.equal(client.calls.length, 0);
});


test("HOSA briefing is tenant-scoped, manager-only and proposal-only", async () => {
  const h = harness({ role: "MANAGER", allRows: (call) => {
    if (call.sql.includes("FROM home_service_requests")) return [
      { id: "request-1", status: "SUBMITTED", safety_review_status: "PENDING" },
      { id: "request-2", status: "ACCEPTED", safety_review_status: "CLEARED" }
    ];
    if (call.sql.includes("FROM home_service_assignments")) return [];
    if (call.sql.includes("FROM home_service_visits")) return [];
    if (call.sql.includes("FROM home_service_disputes")) return [];
    return [];
  }});
  const response = await handleHomeServicesRoute(
    request("/api/home-services/agent/briefing"),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.agent_id, "HOSA");
  assert.equal(result.supervisor_agent_id, "NEXUS_SUPRA");
  assert.equal(result.execution_allowed, false);
  assert.equal(result.approval_required, true);
  assert.deepEqual(result.proposals.map(x => x.action), ["REVIEW_SAFETY","MATCH_ELIGIBLE_PROVIDER"]);
  assert.ok(h.calls.every(call => call.values.length === 1 && call.values[0] === "org-a"));
  assert.ok(h.calls.every(call => /organization_id=\?/.test(call.sql)));

  const client = harness({ role: "CLIENT" });
  const denied = await handleHomeServicesRoute(
    request("/api/home-services/agent/briefing"),
    client.env, client.resolveSession, client.resolveTenant
  );
  assert.equal(denied.status, 403);
  assert.equal(client.calls.length, 0);
});


test("visit progression is blocked when the request is disputed", async () => {
  const h = harness({ role: "INTERVENANT", userId: "provider-a", firstRows: {
    "FROM home_service_visits v": { id: "visit-1", request_id: "request-1", assignment_id: "assignment-1",
      status: "SCHEDULED", provider_user_id: "provider-a", request_status: "DISPUTED" }
  }});
  const response = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/status", { method: "POST", headers: { "idempotency-key": "visit-transition-disputed-001" }, body: { status: "PROVIDER_ON_SITE" } }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "REQUEST_NOT_IN_SCHEDULED_STATE");
  assert.equal(h.batches.length, 0);
});


test("manager cannot schedule a visit after the request entered DISPUTED", async () => {
  const h = harness({ role: "MANAGER", firstRows: (call) => call.sql.includes("JOIN home_service_availability_slots")
    ? { id: "assignment-1", request_id: "request-1", provider_user_id: "provider-a",
        status: "ACCEPTED", availability_slot_id: "slot-1", request_status: "DISPUTED",
        starts_at: "2027-01-10T09:00:00Z", ends_at: "2027-01-10T11:00:00Z", slot_status: "BOOKED" }
    : null
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/visits", { method: "POST", body: { assignment_id: "assignment-1" } }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "REQUEST_NOT_SCHEDULABLE");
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


test("home-services providers can publish future availability idempotently", async () => {
  const slot = { id: "slot-1", service_code: "CLEANING", starts_at: "2027-01-10T09:00:00Z",
    ends_at: "2027-01-10T11:00:00Z", status: "OPEN" };
  const h = harness({ role: "INTERVENANT", userId: "provider-a", firstRows: (call) => {
    if (call.sql.includes("idempotency_key")) return null;
    if (call.sql.includes("FROM home_service_availability_slots WHERE organization_id=? AND id=?")) return slot;
    return null;
  }});
  const response = await handleHomeServicesRoute(
    request("/api/home-services/me/availability", { method: "POST",
      body: { service_code: "CLEANING", starts_at: slot.starts_at, ends_at: slot.ends_at, idempotency_key: "provider-slot-0001" } }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 201);
  assert.match(h.batches[0][0].sql, /INSERT INTO home_service_availability_slots/);
  assert.deepEqual(h.batches[0][0].values.slice(1, 4), ["org-a", "provider-a", "CLEANING"]);

  const manager = harness({ role: "MANAGER" });
  const denied = await handleHomeServicesRoute(
    request("/api/home-services/me/availability"),
    manager.env, manager.resolveSession, manager.resolveTenant
  );
  assert.equal(denied.status, 403);
});

test("home-services manager proposes only a verified provider into an open tenant slot", async () => {
  const h = harness({ role: "MANAGER", userId: "manager-a",
    firstRows: (call) => {
      if (call.sql.includes("idempotency_key")) return null;
      if (call.sql.includes("SELECT id, service_code, status, safety_review_status")) return {
        id: "request-1", service_code: "CLEANING", status: "ACCEPTED", safety_review_status: "CLEARED"
      };
      if (call.sql.includes("FROM home_service_requests r")) return {
        id: "request-1", service_code: "CLEANING", status: "ACCEPTED", safety_review_status: "CLEARED",
        requested_start_at: null, requested_end_at: null, accepted_quote_id: "quote-1", quote_status: "ACCEPTED"
      };
      if (call.sql.includes("FROM home_service_availability_slots")) return {
        id: "slot-1", service_code: "CLEANING", starts_at: "2027-01-10T09:00:00Z",
        ends_at: "2027-01-10T11:00:00Z", status: "OPEN"
      };
      return null;
    },
    allRows: [{ user_id: "provider-a", first_name: "Test", last_name: "Provider" }]
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/assignments", { method: "POST",
      body: { provider_user_id: "provider-a", availability_slot_id: "slot-1",
        quote_id: "quote-1", idempotency_key: "assignment-key-001" } }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 201);
  assert.match(h.batches[0][0].sql, /INSERT INTO home_service_assignments/);
  assert.match(h.batches[0][1].sql, /INSERT INTO home_service_events/);
  assert.equal(h.batches[0][1].values[4], "ASSIGNMENT_PROPOSED");
  assert.deepEqual(h.batches[0][0].values.slice(1, 5), ["org-a", "request-1", "quote-1", "provider-a"]);
});

test("home-services assignment response is restricted to the assigned provider", async () => {
  const assignment = { id: "assignment-1", request_id: "request-1", provider_user_id: "provider-a", status: "PROPOSED" };
  const wrongProvider = harness({ role: "INTERVENANT", userId: "provider-b",
    firstRows: (call) => call.sql.includes("SELECT id,request_id,provider_user_id,status") ? assignment : null });
  const denied = await handleHomeServicesRoute(
    request("/api/home-services/assignments/assignment-1/respond", { method: "POST", body: { decision: "ACCEPTED" } }),
    wrongProvider.env, wrongProvider.resolveSession, wrongProvider.resolveTenant
  );
  assert.equal(denied.status, 403);
  assert.equal(wrongProvider.batches.length, 0);

  const assignedProvider = harness({ role: "INTERVENANT", userId: "provider-a",
    batchResults: [
      { results: [{ id: "assignment-1", status: "ACCEPTED", responded_by_user_id: "provider-a" }] },
      { meta: { changes: 1 } }
    ],
    firstRows: (call) => {
      if (call.sql.includes("SELECT id,request_id,provider_user_id,status")) return assignment;
      if (call.sql.includes("SELECT id,status,responded_at")) return { id: "assignment-1", status: "ACCEPTED", responded_at: "2027-01-01T00:00:00Z", responded_by_user_id: "provider-a" };
      return null;
    }});
  const accepted = await handleHomeServicesRoute(
    request("/api/home-services/assignments/assignment-1/respond", { method: "POST", body: { decision: "ACCEPTED" } }),
    assignedProvider.env, assignedProvider.resolveSession, assignedProvider.resolveTenant
  );
  assert.equal(accepted.status, 200);
  assert.match(assignedProvider.batches[0][0].sql, /responded_by_user_id/);
  assert.match(assignedProvider.batches[0][0].sql, /RETURNING id,status,responded_by_user_id/);
  assert.match(assignedProvider.batches[0][1].sql, /INSERT INTO home_service_events/);
});


test("provider can cancel only their own uncommitted availability slot", async () => {
  const h = harness({ role: "INTERVENANT", userId: "provider-a", firstRows: {
    "SELECT id,provider_user_id,status FROM home_service_availability_slots": {
      id: "slot-1", provider_user_id: "provider-a", status: "OPEN"
    }
  }});
  const response = await handleHomeServicesRoute(
    request("/api/home-services/me/availability/slot-1/cancel", { method: "POST" }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 200);
  assert.match(h.calls[1].sql, /status='CANCELLED'/);

  const committed = harness({ role: "INTERVENANT", userId: "provider-a", firstRows: {
    "SELECT id,provider_user_id,status FROM home_service_availability_slots": {
      id: "slot-2", provider_user_id: "provider-a", status: "BOOKED"
    }
  }});
  const denied = await handleHomeServicesRoute(
    request("/api/home-services/me/availability/slot-2/cancel", { method: "POST" }),
    committed.env, committed.resolveSession, committed.resolveTenant
  );
  assert.equal(denied.status, 409);
  assert.equal(committed.calls.length, 1);
});


test("home-services assignment inbox is restricted to the authenticated provider and tenant", async () => {
  const rows = [{ id: "assignment-a", request_id: "request-a", provider_user_id: "provider-a", status: "PROPOSED" }];
  const h = harness({ role: "INTERVENANT", userId: "provider-a", allRows: rows });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/me/assignments"),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).assignments, rows);
  assert.match(h.calls[0].sql, /a\.organization_id=\? AND a\.provider_user_id=\?/);
  assert.deepEqual(h.calls[0].values, ["org-a", "provider-a"]);

  const manager = harness({ role: "MANAGER", userId: "manager-a" });
  const denied = await handleHomeServicesRoute(
    request("/api/home-services/me/assignments"),
    manager.env, manager.resolveSession, manager.resolveTenant
  );
  assert.equal(denied.status, 403);
});


test("manager availability lookup refuses requests before acceptance or safety clearance", async () => {
  const h = harness({ role: "MANAGER", firstRows: {
    "SELECT id, service_code, status, safety_review_status": {
      id: "request-pending", service_code: "CLEANING", status: "SUBMITTED", safety_review_status: "PENDING"
    }
  }});
  const response = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-pending/providers/provider-a/availability"),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "REQUEST_NOT_READY_FOR_PROVIDER_MATCHING");
  assert.equal(h.calls.some((call) => call.sql.includes("FROM ranked_checks")), false);
  assert.equal(h.calls.some((call) => call.sql.includes("FROM home_service_availability_slots")), false);
});

// Visit-status idempotency contract: route behavior and canonical D1 journal.
const visitFixture = () => ({
  id: "visit-1", request_id: "request-1", assignment_id: "assignment-1",
  status: "SCHEDULED", provider_user_id: "provider-a", client_user_id: "client-a",
  request_status: "SCHEDULED"
});

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

test("visit status transition requires an idempotency key before touching visit state", async () => {
  const h = harness({ role: "INTERVENANT", userId: "provider-a",
    firstRows: (call) => call.sql.includes("FROM home_service_visits v") ? visitFixture() : null });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/status", {
      method: "POST", body: { status: "PROVIDER_ON_SITE" }
    }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, "IDEMPOTENCY_KEY_REQUIRED");
  assert.equal(h.batches.length, 0);
});

test("visit status transition rejects mismatched, oversized and malformed idempotency keys", async () => {
  const cases = [
    { headers: { "idempotency-key": "header-key-0001" }, body: { status: "PROVIDER_ON_SITE", idempotency_key: "body-key-0001" }, error: "IDEMPOTENCY_KEY_MISMATCH" },
    { headers: { "idempotency-key": "x".repeat(201) }, body: { status: "PROVIDER_ON_SITE" }, error: "IDEMPOTENCY_KEY_INVALID" },
    { headers: { "idempotency-key": "bad key 0001" }, body: { status: "PROVIDER_ON_SITE" }, error: "IDEMPOTENCY_KEY_INVALID" }
  ];
  for (const item of cases) {
    const h = harness({ role: "INTERVENANT", userId: "provider-a" });
    const response = await handleHomeServicesRoute(
      request("/api/home-services/visits/visit-1/status", {
        method: "POST", headers: item.headers, body: item.body
      }),
      h.env, h.resolveSession, h.resolveTenant
    );
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, item.error);
    assert.equal(h.batches.length, 0);
  }
});

test("visit status transition stores idempotency record atomically with audit and notification", async () => {
  const h = harness({
    role: "INTERVENANT", userId: "provider-a",
    firstRows: (call) => {
      if (call.sql.includes("FROM home_service_visits v")) return visitFixture();
      if (call.sql.includes("SELECT id,status,started_at,completed_at")) {
        return { id: "visit-1", status: "PROVIDER_ON_SITE", started_at: "2027-01-10 09:00:00" };
      }
      return null;
    }
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/status", {
      method: "POST", headers: { "idempotency-key": "visit-transition-0001" },
      body: { status: "PROVIDER_ON_SITE" }
    }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 200);
  const statements = h.batches[0] || [];
  assert.equal(statements.length, 4);
  assert.ok(statements.some((statement) => /INSERT INTO home_service_visit_idempotency/.test(statement.sql)));
  assert.ok(statements.some((statement) => /UPDATE home_service_visits/.test(statement.sql)));
  assert.ok(statements.some((statement) => /INSERT INTO home_service_events/.test(statement.sql)));
  assert.ok(statements.some((statement) => /INSERT INTO notification_outbox/.test(statement.sql)));
});

test("visit status transition replays the committed result when the D1 batch response is lost", async () => {
  const key = "visit-transition-after-commit-0001";
  const requestHash = await sha256Hex(JSON.stringify({ status: "PROVIDER_ON_SITE" }));
  const stored = {
    request_hash: requestHash,
    response_json: JSON.stringify({ ok: true, visit: { id: "visit-1", status: "PROVIDER_ON_SITE" } })
  };
  let committed = false;
  const h = harness({
    role: "INTERVENANT", userId: "provider-a",
    firstRows: (call) => call.sql.includes("FROM home_service_visits v") ? visitFixture()
      : call.sql.includes("FROM home_service_visit_idempotency") ? (committed ? stored : null)
      : null,
    batchImpl: async () => {
      // Model the transport failing after D1 has committed the atomic batch.
      committed = true;
      throw new Error("simulated response timeout after commit");
    }
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/status", {
      method: "POST", headers: { "idempotency-key": key },
      body: { status: "PROVIDER_ON_SITE" }
    }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).idempotent_replay, true);
  assert.equal(h.batches.length, 1);
  assert.equal(h.calls.filter((call) => call.sql.includes("FROM home_service_visit_idempotency")).length, 2);
});

test("visit status transition remains retryable when the D1 batch fails before commit", async () => {
  const key = "visit-transition-before-commit-0001";
  let attempts = 0;
  const h = harness({
    role: "INTERVENANT", userId: "provider-a",
    firstRows: (call) => {
      if (call.sql.includes("FROM home_service_visits v")) return visitFixture();
      if (call.sql.includes("FROM home_service_visit_idempotency")) return null;
      if (call.sql.includes("SELECT id,status,started_at,completed_at")) {
        return { id: "visit-1", status: "PROVIDER_ON_SITE", started_at: "2027-01-10 09:00:00" };
      }
      return null;
    },
    batchImpl: async (statements) => {
      attempts += 1;
      if (attempts === 1) throw new Error("simulated failure before commit");
      return statements.map(() => ({ meta: { changes: 1 } }));
    }
  });
  const makeRequest = () => handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/status", {
      method: "POST", headers: { "idempotency-key": key },
      body: { status: "PROVIDER_ON_SITE" }
    }),
    h.env, h.resolveSession, h.resolveTenant
  );
  const failed = await makeRequest();
  assert.equal(failed.status, 503);
  assert.equal((await failed.json()).retryable, true);
  const retried = await makeRequest();
  assert.equal(retried.status, 200);
  assert.equal((await retried.json()).idempotent_replay, false);
  assert.equal(attempts, 2);
  assert.equal(h.batches.length, 2);
});

test("same idempotency key and same visit transition replay the stored result without writes", async () => {
  const key = "visit-transition-replay-0001";
  const requestHash = await sha256Hex(JSON.stringify({ status: "PROVIDER_ON_SITE" }));
  const stored = {
    request_hash: requestHash,
    response_json: JSON.stringify({ ok: true, visit: { id: "visit-1", status: "PROVIDER_ON_SITE" } })
  };
  const h = harness({ role: "INTERVENANT", userId: "provider-a",
    firstRows: (call) => call.sql.includes("FROM home_service_visit_idempotency") ? stored
      : call.sql.includes("FROM home_service_visits v") ? visitFixture() : null });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/status", {
      method: "POST", headers: { "idempotency-key": key }, body: { status: "PROVIDER_ON_SITE" }
    }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).idempotent_replay, true);
  assert.equal(h.batches.length, 0);
  const lookup = h.calls.find((call) => call.sql.includes("FROM home_service_visit_idempotency"));
  assert.deepEqual(lookup.values, ["org-a", "provider-a", "visit-1", key]);
});

test("idempotent replay never bypasses current visit assignment authorization", async () => {
  const key = "visit-transition-unauthorized-001";
  const requestHash = await sha256Hex(JSON.stringify({ status: "PROVIDER_ON_SITE" }));
  const h = harness({ role: "INTERVENANT", userId: "provider-b",
    firstRows: (call) => call.sql.includes("FROM home_service_visits v") ? visitFixture()
      : call.sql.includes("FROM home_service_visit_idempotency") ? {
        request_hash: requestHash,
        response_json: JSON.stringify({ ok: true, visit: { id: "visit-1", status: "PROVIDER_ON_SITE" } })
      } : null });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/status", {
      method: "POST", headers: { "idempotency-key": key }, body: { status: "PROVIDER_ON_SITE" }
    }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "FORBIDDEN");
  assert.equal(h.batches.length, 0);
  assert.equal(h.calls.some((call) => call.sql.includes("FROM home_service_visit_idempotency")), false);
});

test("same idempotency key with a different transition payload returns 409", async () => {
  const key = "visit-transition-replay-0002";
  const requestHash = await sha256Hex(JSON.stringify({ status: "PROVIDER_ON_SITE" }));
  const stored = {
    request_hash: requestHash,
    response_json: JSON.stringify({ ok: true, visit: { id: "visit-1", status: "PROVIDER_ON_SITE" } })
  };
  const h = harness({ role: "INTERVENANT", userId: "provider-a",
    firstRows: (call) => call.sql.includes("FROM home_service_visit_idempotency") ? stored
      : call.sql.includes("FROM home_service_visits v") ? visitFixture() : null });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/status", {
      method: "POST", headers: { "idempotency-key": key }, body: { status: "IN_PROGRESS" }
    }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "IDEMPOTENCY_KEY_REUSED");
  assert.equal(h.batches.length, 0);
});

test("visit transition idempotency lookup is isolated by organization and actor", async () => {
  const key = "visit-transition-tenant-0001";
  const requestHash = await sha256Hex(JSON.stringify({ status: "PROVIDER_ON_SITE" }));
  const h = harness({ role: "INTERVENANT", userId: "provider-a", organizationId: "org-b",
    firstRows: (call) => call.sql.includes("FROM home_service_visit_idempotency") ? null
      : call.sql.includes("FROM home_service_visits v") ? visitFixture()
      : call.sql.includes("SELECT id,status,started_at,completed_at")
        ? { id: "visit-1", status: "PROVIDER_ON_SITE", started_at: "2027-01-10 09:00:00" } : null });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/status", {
      method: "POST", headers: { "idempotency-key": key }, body: { status: "PROVIDER_ON_SITE" }
    }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).idempotent_replay, false);
  const lookup = h.calls.find((call) => call.sql.includes("FROM home_service_visit_idempotency"));
  assert.deepEqual(lookup.values, ["org-b", "provider-a", "visit-1", key]);
});

test("a timeout after D1 commit is recovered by replaying the stored result", async () => {
  const key = "visit-transition-timeout-after-0001";
  const requestHash = await sha256Hex(JSON.stringify({ status: "PROVIDER_ON_SITE" }));
  let committed = false;
  let firstBatch = true;
  let failJournalReadOnce = true;
  const stored = {
    request_hash: requestHash,
    response_json: JSON.stringify({ ok: true, visit: { id: "visit-1", status: "PROVIDER_ON_SITE" } })
  };
  const h = harness({
    role: "INTERVENANT", userId: "provider-a",
    firstRows: (call) => {
      if (call.sql.includes("FROM home_service_visit_idempotency")) {
        if (committed && failJournalReadOnce) { failJournalReadOnce = false; throw new Error("simulated transient journal read timeout"); }
        return committed ? stored : null;
      }
      if (call.sql.includes("FROM home_service_visits v")) return visitFixture();
      return null;
    },
    batchImpl: async () => {
      if (firstBatch) {
        firstBatch = false;
        committed = true;
        throw new Error("simulated response timeout after commit");
      }
      return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }, { meta: { changes: 1 } }, { meta: { changes: 1 } }];
    }
  });
  const first = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/status", {
      method: "POST", headers: { "idempotency-key": key }, body: { status: "PROVIDER_ON_SITE" }
    }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.notEqual(first.status, 200);
  const retry = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/status", {
      method: "POST", headers: { "idempotency-key": key }, body: { status: "PROVIDER_ON_SITE" }
    }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).idempotent_replay, true);
  assert.equal(h.batches.length, 1);
});

test("a timeout before D1 commit leaves no journal and the retry performs one transition", async () => {
  const key = "visit-transition-timeout-before-0001";
  const requestHash = await sha256Hex(JSON.stringify({ status: "PROVIDER_ON_SITE" }));
  let committed = false;
  let calls = 0;
  const h = harness({
    role: "INTERVENANT", userId: "provider-a",
    firstRows: (call) => {
      if (call.sql.includes("FROM home_service_visit_idempotency")) return committed ? {
        request_hash: requestHash,
        response_json: JSON.stringify({ ok: true, visit: { id: "visit-1", status: "PROVIDER_ON_SITE" } })
      } : null;
      if (call.sql.includes("FROM home_service_visits v")) return visitFixture();
      if (call.sql.includes("SELECT id,status,started_at,completed_at")) return {
        id: "visit-1", status: "PROVIDER_ON_SITE", started_at: "2027-01-10 09:00:00"
      };
      return null;
    },
    batchImpl: async () => {
      calls++;
      if (calls === 1) throw new Error("simulated timeout before commit");
      committed = true;
      return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }, { meta: { changes: 1 } }, { meta: { changes: 1 } }];
    }
  });
  const first = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/status", {
      method: "POST", headers: { "idempotency-key": key }, body: { status: "PROVIDER_ON_SITE" }
    }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.notEqual(first.status, 200);
  const retry = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/status", {
      method: "POST", headers: { "idempotency-key": key }, body: { status: "PROVIDER_ON_SITE" }
    }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(retry.status, 200);
  assert.equal(calls, 2);
  assert.equal(h.batches.length, 2);
});

 
test("quote creation rejects conflicting or malformed idempotency keys before D1 access", async () => {
  const cases = [
    {
      headers: { "idempotency-key": "header-quote-0001" },
      body: { total_amount_minor: 12000, provider_amount_minor: 10000, platform_fee_minor: 2000, idempotency_key: "body-quote-0001" },
      error: "IDEMPOTENCY_KEY_MISMATCH"
    },
    {
      headers: { "idempotency-key": "bad key 0001" },
      body: { total_amount_minor: 12000, provider_amount_minor: 10000, platform_fee_minor: 2000 },
      error: "IDEMPOTENCY_KEY_INVALID"
    },
    {
      headers: { "idempotency-key": "x".repeat(201) },
      body: { total_amount_minor: 12000, provider_amount_minor: 10000, platform_fee_minor: 2000 },
      error: "IDEMPOTENCY_KEY_INVALID"
    }
  ];
  for (const item of cases) {
    const h = harness({ role: "MANAGER" });
    const response = await handleHomeServicesRoute(
      request("/api/home-services/requests/request-1/quotes", {
        method: "POST", headers: item.headers, body: item.body
      }),
      h.env, h.resolveSession, h.resolveTenant
    );
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, item.error);
    assert.equal(h.calls.length, 0);
    assert.equal(h.batches.length, 0);
  }
});

test("quote creation accepts a valid body-only idempotency key without truncation", async () => {
  const h = harness({ role: "MANAGER", firstRows: (call) => {
    if (call.sql.includes("SELECT id,status,safety_review_status")) {
      return { id: "request-1", status: "QUALIFYING", safety_review_status: "CLEARED" };
    }
    if (call.sql.includes("COALESCE(MAX(version),0)")) return { version: 0 };
    return null;
  }});
  const response = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/quotes", {
      method: "POST",
      body: { total_amount_minor: 12000, provider_amount_minor: 10000, platform_fee_minor: 2000, idempotency_key: "quote-key-0001" }
    }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 201);
  assert.equal((await response.json()).quote.status, "DRAFT");
  assert.equal(h.batches.length, 1);
  assert.match(h.batches[0][0].sql, /INSERT INTO home_service_quotes/);
  assert.equal(h.batches[0][0].values[8], "quote-key-0001");
});


test("concurrent safety-review loser emits no audit event and returns a conflict", async () => {
  const h = harness({
    role: "MANAGER",
    userId: "manager-a",
    firstRows: { "SELECT id,safety_review_status": { id: "request-1", safety_review_status: "PENDING" } },
    batchResults: [{ meta: { changes: 0 } }, { meta: { changes: 0 } }]
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/safety-review", {
      method: "POST", body: { decision: "CLEARED" }
    }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "SAFETY_REVIEW_STATE_CONFLICT");
  assert.equal(h.batches.length, 1);
  assert.match(h.batches[0][1].sql, /WHERE changes\(\)=1/);
});

test("concurrent qualification loser emits no audit event and returns a conflict", async () => {
  const h = harness({
    role: "MANAGER",
    userId: "manager-a",
    firstRows: { "SELECT id,status,safety_review_status": {
      id: "request-1", status: "SUBMITTED", safety_review_status: "CLEARED"
    }},
    batchResults: [{ meta: { changes: 0 } }, { meta: { changes: 0 } }]
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/qualify", { method: "POST", body: {} }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "REQUEST_QUALIFICATION_STATE_CONFLICT");
  assert.equal(h.batches.length, 1);
  assert.match(h.batches[0][1].sql, /WHERE changes\(\)=1/);
});

 
test("concurrent assignment response loser cannot emit a success audit event", async () => {
  const assignment = { id: "assignment-1", request_id: "request-1", provider_user_id: "provider-a", status: "PROPOSED" };
  const h = harness({ role: "INTERVENANT", userId: "provider-a",
    firstRows: (call) => call.sql.includes("SELECT id,request_id,provider_user_id,status") ? assignment : null,
    batchResults: [{ meta: { changes: 0 } }, { meta: { changes: 0 } }]
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/assignments/assignment-1/respond", {
      method: "POST", body: { decision: "ACCEPTED" }
    }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "ASSIGNMENT_RESPONSE_STATE_CONFLICT");
  assert.equal(h.batches.length, 1);
  assert.match(h.batches[0][1].sql, /WHERE changes\(\)=1/);
});


test("visit scheduling race loser creates no audit or notification and returns conflict", async () => {
  const h = harness({ role: "MANAGER", userId: "manager-a",
    firstRows: (call) => {
      if (call.sql.includes("JOIN home_service_availability_slots")) return {
        id: "assignment-1", request_id: "request-1", provider_user_id: "provider-a", client_user_id: "client-a",
        status: "ACCEPTED", availability_slot_id: "slot-1", request_status: "ACCEPTED",
        starts_at: "2027-01-10T09:00:00Z", ends_at: "2027-01-10T11:00:00Z", slot_status: "BOOKED"
      };
      return null;
    },
    batchResults: [{ meta: { changes: 0 } }, { meta: { changes: 0 } }, { meta: { changes: 0 } }, { meta: { changes: 0 } }]
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/requests/request-1/visits", { method: "POST", body: { assignment_id: "assignment-1" } }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "VISIT_SCHEDULE_STATE_CONFLICT");
  assert.match(h.batches[0][1].sql, /WHERE changes\(\)=1/);
  assert.match(h.batches[0][2].sql, /AND changes\(\)=1/);
  assert.match(h.batches[0][3].sql, /AND changes\(\)=1/);
});


test("dispute status transition fails closed when D1 omits change metadata", async () => {
  const h = harness({ role: "MANAGER", userId: "manager-a",
    firstRows: (call) => call.sql.includes("SELECT id,request_id,opened_by_user_id,status FROM home_service_disputes")
      ? { id: "dispute-1", request_id: "request-1", opened_by_user_id: "client-a", status: "OPEN" }
      : null,
    batchResults: [{}, { meta: { changes: 0 } }, { meta: { changes: 0 } }]
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/disputes/dispute-1/status", { method: "POST", body: { status: "INVESTIGATING" } }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "DISPUTE_STATE_CONFLICT");
  assert.equal(h.calls.some((call) => call.sql.includes("SELECT id,category,status,created_at,updated_at FROM home_service_disputes")), false);
});


test("assignment response loser cannot report success even if the competing response used the same decision", async () => {
  const h = harness({ role: "INTERVENANT", userId: "provider-a",
    firstRows: (call) => {
      if (call.sql.includes("SELECT id,request_id,provider_user_id,status")) {
        return { id: "assignment-1", request_id: "request-1", provider_user_id: "provider-a", status: "PROPOSED" };
      }
      if (call.sql.includes("SELECT id,status,responded_at,responded_by_user_id")) {
        return { id: "assignment-1", status: "ACCEPTED", responded_by_user_id: "provider-a" };
      }
      return null;
    },
    batchResults: [{ meta: { changes: 0 } }, { meta: { changes: 0 } }]
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/assignments/assignment-1/respond", {
      method: "POST", body: { decision: "ACCEPTED" }
    }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "ASSIGNMENT_RESPONSE_STATE_CONFLICT");
  assert.equal(h.calls.some((call) => call.sql.includes("SELECT id,status,responded_at,responded_by_user_id")), false);
});

test("assignment response cannot resolve an assignment from another organization", async () => {
  const h = harness({
    role: "INTERVENANT",
    userId: "provider-a",
    organizationId: "org-current",
    firstRows: () => null
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/assignments/assignment-from-other-org/respond", {
      method: "POST",
      body: { decision: "ACCEPTED" }
    }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 404);
  assert.equal((await response.json()).error, "ASSIGNMENT_NOT_FOUND");
  assert.equal(h.calls.length, 1);
  assert.match(h.calls[0].sql, /WHERE organization_id=\? AND id=\?/);
  assert.deepEqual(h.calls[0].values, ["org-current", "assignment-from-other-org"]);
  assert.equal(h.batches.length, 0);
});

test("quote acceptance cannot resolve a quote from another organization", async () => {
  const h = harness({
    role: "CLIENT",
    userId: "client-a",
    organizationId: "org-current",
    firstRows: () => null
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/quotes/quote-from-other-org/accept", {
      method: "POST",
      body: {}
    }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 404);
  assert.equal((await response.json()).error, "HOME_SERVICE_QUOTE_NOT_FOUND");
  assert.equal(h.calls.length, 1);
  assert.match(h.calls[0].sql, /WHERE q\.organization_id=\? AND q\.id=\?/);
  assert.deepEqual(h.calls[0].values, ["org-current", "quote-from-other-org"]);
  assert.equal(h.batches.length, 0);
});

test("concurrent quote acceptance loser returns conflict without a success audit", async () => {
  const h = harness({
    role: "CLIENT",
    userId: "client-a",
    firstRows: {
      "JOIN home_service_requests": {
        id: "quote-1", request_id: "request-1", status: "ISSUED",
        client_user_id: "client-a", request_status: "QUOTED", safety_review_status: "CLEARED"
      }
    },
    batchResults: [
      { meta: { changes: 0 } },
      { meta: { changes: 0 } },
      { meta: { changes: 0 } }
    ]
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/quotes/quote-1/accept", { method: "POST", body: {} }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "QUOTE_ACCEPT_STATE_CONFLICT");
  assert.equal(h.batches.length, 1);
  assert.equal(h.batches[0].length, 3);
  assert.match(h.batches[0][0].sql, /status='ISSUED'/);
  assert.match(h.batches[0][1].sql, /status='QUOTED'.*changes\(\)=1/s);
  assert.match(h.batches[0][2].sql, /WHERE changes\(\)=1/);
  assert.equal(h.batches[0][2].values[4], "QUOTE_ACCEPTED");
});

test("photo evidence upload is rolled back when consent is revoked during the R2 write", async () => {
  const h = harness({ role: "INTERVENANT", userId: "provider-a",
    firstRows: (call) => call.sql.includes("SELECT v.id,v.organization_id")
      ? { id: "visit-1", organization_id: "org-a", request_id: "request-1", assignment_id: "assignment-1",
          status: "IN_PROGRESS", provider_user_id: "provider-a", client_user_id: "client-a" }
      : { id: "consent-grant", action: "GRANTED", created_at: "2026-12-16 08:00:00" }
  });
  const deleted = [];
  const put = [];
  h.env.HOME_SERVICE_EVIDENCE_BUCKET = {
    async put(key) { put.push(key); },
    async delete(key) { deleted.push(key); }
  };
  const batchSql = [];
  h.DB.batch = async (statements) => {
    batchSql.push(...statements.map((statement) => statement.sql));
    return [{ meta: { changes: 0 } }, { meta: { changes: 0 } }];
  };
  const response = await handleHomeServicesRoute(
    new Request("https://api.test/api/home-services/visits/visit-1/evidence", {
      method: "POST", headers: { "content-type": "image/png", "x-evidence-type": "AFTER" },
      body: new Uint8Array([137,80,78,71,13,10,26,10])
    }), h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "VISUAL_EVIDENCE_CONSENT_REVOKED");
  assert.equal(put.length, 1);
  assert.deepEqual(deleted, put);
  assert.match(batchSql[0], /NOT EXISTS/);
  assert.match(batchSql[0], /n\.rowid>c\.rowid/);
});

test("client consent revocation is appended and audited without rewriting prior consent", async () => {
  const visit = { id: "visit-1", organization_id: "org-a", request_id: "request-1",
    assignment_id: "assignment-1", status: "IN_PROGRESS", provider_user_id: "provider-a", client_user_id: "client-a" };
  const h = harness({ role: "CLIENT", userId: "client-a",
    firstRows: (call) => call.sql.includes("SELECT v.id,v.organization_id") ? visit : null
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/evidence-consent", {
      method: "POST", body: { action: "REVOKED" }
    }), h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 201);
  const consentInsert = h.batches[0][0];
  assert.match(consentInsert.sql, /INSERT INTO home_service_visit_evidence_consents/);
  assert.match(consentInsert.sql, /VALUES \(\?,\?,\?,\?,\?,\?,'VISUAL_EVIDENCE'\)/);
  assert.doesNotMatch(consentInsert.sql, /UPDATE|DELETE/i);
  assert.equal(consentInsert.values[5], "REVOKED");
  assert.equal(h.batches[0][1].values[4], "VISUAL_EVIDENCE_CONSENT_REVOKED");
  assert.equal((await response.json()).consent.action, "REVOKED");
});

test("only the assigned provider can read the latest visit evidence consent", async () => {
  const visit = { id: "visit-1", organization_id: "org-a", request_id: "request-1",
    assignment_id: "assignment-1", status: "IN_PROGRESS", provider_user_id: "provider-a", client_user_id: "client-a" };
  const assigned = harness({ role: "INTERVENANT", userId: "provider-a",
    firstRows: (call) => {
      if (call.sql.includes("SELECT v.id,v.organization_id")) return visit;
      if (call.sql.includes("FROM home_service_visit_evidence_consents")) {
        return { id: "consent-2", action: "REVOKED", created_at: "2026-12-17 09:00:00" };
      }
      return null;
    }
  });
  const allowed = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/evidence-consent"),
    assigned.env, assigned.resolveSession, assigned.resolveTenant
  );
  assert.equal(allowed.status, 200);
  assert.equal((await allowed.json()).consent.status, "REVOKED");
  const latestQuery = assigned.calls.find((call) => call.sql.includes("FROM home_service_visit_evidence_consents"));
  assert.match(latestQuery.sql, /ORDER BY rowid DESC/);

  const unrelated = harness({ role: "INTERVENANT", userId: "provider-b",
    firstRows: (call) => call.sql.includes("SELECT v.id,v.organization_id") ? visit : null
  });
  const denied = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/evidence-consent"),
    unrelated.env, unrelated.resolveSession, unrelated.resolveTenant
  );
  assert.equal(denied.status, 404);
  assert.equal(unrelated.calls.some((call) => call.sql.includes("FROM home_service_visit_evidence_consents")), false);
});

test("consent status read fails closed when D1 cannot return the latest record", async () => {
  const visit = { id: "visit-1", organization_id: "org-a", request_id: "request-1",
    assignment_id: "assignment-1", status: "IN_PROGRESS", provider_user_id: "provider-a", client_user_id: "client-a" };
  const h = harness({ role: "CLIENT", userId: "client-a",
    firstRows: (call) => {
      if (call.sql.includes("SELECT v.id,v.organization_id")) return visit;
      if (call.sql.includes("FROM home_service_visit_evidence_consents")) throw new Error("D1 read unavailable");
      return null;
    }
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/evidence-consent"),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "CONSENT_STATUS_FAILED");
});
 
test("visit consent status is not queried across organization boundaries", async () => {
  const h = harness({ role: "CLIENT", userId: "client-a", organizationId: "org-b",
    firstRows: (call) => call.sql.includes("SELECT v.id,v.organization_id") ? null : null
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/evidence-consent"),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 404);
  assert.equal((await response.json()).error, "VISIT_NOT_FOUND");
  assert.equal(h.calls.length, 1);
  assert.match(h.calls[0].sql, /WHERE v\.organization_id=\? AND v\.id=\?/);
  assert.equal(h.calls.some((call) => call.sql.includes("FROM home_service_visit_evidence_consents")), false);
});

test("photo evidence rejects a spoofed image content type before writing to R2", async () => {
  const visit = { id: "visit-1", organization_id: "org-a", request_id: "request-1",
    assignment_id: "assignment-1", status: "IN_PROGRESS", provider_user_id: "provider-a", client_user_id: "client-a" };
  const h = harness({ role: "INTERVENANT", userId: "provider-a",
    firstRows: (call) => {
      if (call.sql.includes("SELECT v.id,v.organization_id")) return visit;
      if (call.sql.includes("FROM home_service_visit_evidence_consents")) {
        return { id: "consent-1", action: "GRANTED", created_at: "2026-12-17 08:00:00" };
      }
      return null;
    }
  });
  let putCount = 0;
  h.env.HOME_SERVICE_EVIDENCE_BUCKET = {
    async put() { putCount++; },
    async delete() {}
  };
  const response = await handleHomeServicesRoute(
    new Request("https://api.test/api/home-services/visits/visit-1/evidence", {
      method: "POST",
      headers: { "content-type": "image/png", "x-evidence-type": "AFTER" },
      body: new Uint8Array([0x4d,0x5a,0x00,0x01,0x02,0x03,0x04,0x05])
    }), h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 415);
  assert.equal((await response.json()).error, "EVIDENCE_CONTENT_MISMATCH");
  assert.equal(putCount, 0);
  assert.equal(h.batches.length, 0);
});

test("evidence download rejects an R2 object bound to a different request", async () => {
  const h = harness({ role: "CLIENT", userId: "client-a" });
  h.DB.prepare = () => ({
    bind() { return this; },
    async first() { return { id: "evidence-1", visit_id: "visit-1", request_id: "request-1",
      object_key: "home-services/evidence/private", content_type: "image/png", evidence_type: "AFTER",
      provider_user_id: "provider-a", client_user_id: "client-a", sha256: "abc123" }; }
  });
  h.env.HOME_SERVICE_EVIDENCE_BUCKET = { async get() {
    return { body: new Blob(["png"]).stream(), customMetadata: {
      organizationId: "org-a", requestId: "request-other", visitId: "visit-1", evidenceId: "evidence-1", sha256: "abc123"
    } };
  } };
  const response = await handleHomeServicesRoute(
    request("/api/home-services/evidence/evidence-1/content"),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "EVIDENCE_OBJECT_INTEGRITY_MISMATCH");
});

test("provider cannot download visual evidence after client consent is revoked", async () => {
  // Revocation must be checked before the bucket is read, regardless of the stored object.
  const h = harness({ role: "INTERVENANT", userId: "provider-a" });
  h.DB.prepare = (sql) => ({
    bind() { return this; },
    async first() {
      if (sql.includes("FROM home_service_evidence e")) return {
        id: "evidence-1", visit_id: "visit-1", request_id: "request-1",
        object_key: "home-services/evidence/private", content_type: "image/png", evidence_type: "AFTER",
        provider_user_id: "provider-a", client_user_id: "client-a", sha256: "abc123"
      };
      if (sql.includes("FROM home_service_visit_evidence_consents")) return { action: "REVOKED" };
      return null;
    }
  });
  let getCount = 0;
  h.env.HOME_SERVICE_EVIDENCE_BUCKET = { async get() { getCount++; return null; } };
  const response = await handleHomeServicesRoute(
    request("/api/home-services/evidence/evidence-1/content"),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "VISUAL_EVIDENCE_ACCESS_REVOKED");
  assert.equal(getCount, 0);
});

test("photo evidence upload fails closed when D1 consent lookup throws", async () => {
  const visit = { id: "visit-1", organization_id: "org-a", request_id: "request-1",
    assignment_id: "assignment-1", status: "IN_PROGRESS", provider_user_id: "provider-a", client_user_id: "client-a" };
  const h = harness({ role: "INTERVENANT", userId: "provider-a",
    firstRows: (call) => {
      if (call.sql.includes("SELECT v.id,v.organization_id")) return visit;
      if (call.sql.includes("FROM home_service_visit_evidence_consents")) throw new Error("D1 unavailable");
      return null;
    }
  });
  let putCount = 0;
  h.env.HOME_SERVICE_EVIDENCE_BUCKET = {
    async put() { putCount++; },
    async delete() {}
  };
  const response = await handleHomeServicesRoute(
    new Request("https://api.test/api/home-services/visits/visit-1/evidence", {
      method: "POST",
      headers: { "content-type": "image/png", "x-evidence-type": "AFTER" },
      body: new Uint8Array([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,0x00,0x00,0x00,0x0d,0x49,0x48,0x44,0x52])
    }), h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "VISUAL_EVIDENCE_CONSENT_CHECK_FAILED");
  assert.equal(putCount, 0);
  assert.equal(h.batches.length, 0);
});

test("visit evidence consent read fails closed when visit access D1 lookup throws", async () => {
  const h = harness({ role: "CLIENT", userId: "client-a" });
  h.DB.prepare = () => ({
    bind() { return this; },
    async first() { throw new Error("D1 unavailable"); }
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/evidence-consent"),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "VISIT_ACCESS_CHECK_FAILED");
});

test("provider evidence download fails closed when consent lookup throws", async () => {
  const h = harness({ role: "INTERVENANT", userId: "provider-a" });
  h.DB.prepare = (sql) => ({
    bind() { return this; },
    async first() {
      if (sql.includes("FROM home_service_evidence e")) return {
        id: "evidence-1", visit_id: "visit-1", request_id: "request-1",
        object_key: "home-services/evidence/private", content_type: "image/png", evidence_type: "AFTER",
        provider_user_id: "provider-a", client_user_id: "client-a", sha256: "abc123"
      };
      if (sql.includes("FROM home_service_visit_evidence_consents")) throw new Error("D1 unavailable");
      return null;
    }
  });
  let getCount = 0;
  h.env.HOME_SERVICE_EVIDENCE_BUCKET = { async get() { getCount++; return null; } };
  const response = await handleHomeServicesRoute(
    request("/api/home-services/evidence/evidence-1/content"),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "EVIDENCE_DOWNLOAD_FAILED");
  assert.equal(getCount, 0);
});

test("visit evidence listing returns controlled 503 when evidence query fails", async () => {
  const visit = { id: "visit-1", organization_id: "org-a", request_id: "request-1",
    assignment_id: "assignment-1", status: "IN_PROGRESS", provider_user_id: "provider-a", client_user_id: "client-a" };
  const h = harness({ role: "CLIENT", userId: "client-a" });
  h.DB.prepare = () => ({
    bind() { return this; },
    async first() { return visit; },
    async all() { throw new Error("D1 unavailable"); }
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/evidence"),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "EVIDENCE_LIST_FAILED");
});

test("visit evidence listing does not query evidence across organization boundaries", async () => {
  const h = harness({ role: "CLIENT", userId: "client-a", organizationId: "org-b",
    firstRows: (call) => call.sql.includes("SELECT v.id,v.organization_id") ? null : null
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/evidence"),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 404);
  assert.equal((await response.json()).error, "VISIT_NOT_FOUND");
  assert.equal(h.calls.length, 1);
  assert.match(h.calls[0].sql, /WHERE v\.organization_id=\? AND v\.id=\?/);
  assert.equal(h.calls.some((call) => call.sql.includes("FROM home_service_evidence")), false);
});

test("provider cannot list visit evidence assigned to another provider", async () => {
  const h = harness({ role: "INTERVENANT", userId: "provider-other",
    firstRows: (call) => call.sql.includes("SELECT v.id,v.organization_id")
      ? { id: "visit-1", organization_id: "org-a", request_id: "request-1",
          assignment_id: "assignment-1", status: "IN_PROGRESS",
          provider_user_id: "provider-assigned", client_user_id: "client-a" }
      : null
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/evidence"),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 404);
  assert.equal((await response.json()).error, "VISIT_NOT_FOUND");
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls.some((call) => call.sql.includes("FROM home_service_evidence")), false);
});

test("visit status transition fails closed when the idempotency lookup throws", async () => {
  const h = harness({ role: "INTERVENANT", userId: "provider-a" });
  h.DB.prepare = (sql) => ({
    bind() { return this; },
    async first() {
      if (sql.includes("FROM home_service_visits v")) return visitFixture();
      if (sql.includes("FROM home_service_visit_idempotency")) throw new Error("D1 unavailable");
      return null;
    }
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/status", {
      method: "POST",
      headers: { "idempotency-key": "visit-status-d1-read-0001" },
      body: { status: "PROVIDER_ON_SITE" }
    }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "IDEMPOTENCY_LOOKUP_FAILED");
  assert.equal(h.batches.length, 0);
});


test("visit status update returns retryable 503 when the initial D1 state read fails", async () => {
  const h = harness({ role: "INTERVENANT", userId: "provider-a",
    firstRows: (call) => {
      if (call.sql.includes("FROM home_service_visits v")) throw new Error("D1 unavailable");
      return null;
    }
  });
  const response = await handleHomeServicesRoute(
    request("/api/home-services/visits/visit-1/status", {
      method: "POST",
      headers: { "idempotency-key": "visit-status-d1-read-0002" },
      body: { status: "PROVIDER_ON_SITE" }
    }),
    h.env, h.resolveSession, h.resolveTenant
  );
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "VISIT_STATE_READ_FAILED");
  assert.equal(h.batches.length, 0);
});
