import { beforeAll, describe, expect, it } from "vitest";
import { env, exports } from "cloudflare:workers";
import { handleHomeServicesRoute } from "../src/home-services-routes.js";

const worker = exports.default;
const ORIGIN = "https://belybuz-fail-closed-pages-se.prochelia.pages.dev";

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

async function hashToken(token) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return base64url(new Uint8Array(digest));
}

async function seedUser({ id, role, organizationId, organizationRole }) {
  const token = `home-services-${id}-session-token`;
  await env.DB.prepare(
    "INSERT INTO users (id,role,email,first_name,last_name,status) VALUES (?,?,?,?,?,'active')"
  ).bind(id, role, `${id}@example.invalid`, "Home", "Services").run();
  await env.DB.prepare(
    "INSERT INTO sessions (id,user_id,token_hash,expires_at) VALUES (?,?,?,datetime('now','+1 day'))"
  ).bind(`home-session-${id}`, id, await hashToken(token)).run();
  if (organizationRole === "OWNER") {
    await env.DB.prepare(
      "INSERT INTO organizations (id,slug,name,country_code,status,created_by_user_id,creation_key) VALUES (?,?,?,'FR','ACTIVE',?,?)"
    ).bind(organizationId, organizationId, organizationId, id, `create-${id}`).run();
  }
  await env.DB.prepare(
    "INSERT INTO organization_memberships (id,organization_id,user_id,role,status) VALUES (?,?,?,?,'ACTIVE')"
  ).bind(`home-membership-${id}`, organizationId, id, organizationRole).run();
  return token;
}

async function callApi({ token, organizationId, path, method = "GET", body }) {
  const headers = {
    cookie: `prochelia_session=${token}`,
    origin: ORIGIN,
    "x-belybuz-organization-id": organizationId
  };
  if (body !== undefined) headers["content-type"] = "application/json";
  return worker.fetch(new Request(`https://belybuz.test${path}`, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body)
  }), env, { waitUntil() {} });
}

describe("HOME_SERVICES request and quote journey in the authenticated Workers runtime", () => {
  let managerToken;
  let clientToken;
  let otherTenantClientToken;
  let providerToken;

  beforeAll(async () => {
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, role TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
      first_name TEXT, last_name TEXT, phone TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`).run();
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`).run();
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS organizations (
      id TEXT PRIMARY KEY NOT NULL, slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 160),
      legal_name TEXT, country_code TEXT NOT NULL DEFAULT 'FR' CHECK (country_code GLOB '[A-Z][A-Z]'),
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','ARCHIVED')),
      created_by_user_id TEXT NOT NULL, creation_key TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE RESTRICT,
      UNIQUE(created_by_user_id,creation_key)
    )`).run();
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS organization_memberships (
      id TEXT PRIMARY KEY NOT NULL, organization_id TEXT NOT NULL, user_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('OWNER','ADMIN','MANAGER','MEMBER','FINANCE','READ_ONLY','CLIENT','INTERVENANT','ENTREPRISE')),
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','REVOKED')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (organization_id) REFERENCES organizations(id), FOREIGN KEY (user_id) REFERENCES users(id),
      UNIQUE (organization_id,user_id)
    )`).run();
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS home_service_requests (
      id TEXT PRIMARY KEY NOT NULL, organization_id TEXT NOT NULL, client_user_id TEXT NOT NULL,
      service_code TEXT NOT NULL, details_object_key TEXT, address_object_key TEXT,
      requested_start_at TEXT, requested_end_at TEXT, urgency TEXT NOT NULL DEFAULT 'NORMAL',
      safety_review_status TEXT NOT NULL DEFAULT 'PENDING', safety_reviewed_by_user_id TEXT,
      status TEXT NOT NULL DEFAULT 'SUBMITTED', idempotency_key TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      transition_token TEXT,
      UNIQUE (organization_id,id), UNIQUE (organization_id,client_user_id,idempotency_key),
      FOREIGN KEY (organization_id) REFERENCES organizations(id),
      FOREIGN KEY (organization_id,client_user_id) REFERENCES organization_memberships(organization_id,user_id),
      FOREIGN KEY (organization_id,safety_reviewed_by_user_id) REFERENCES organization_memberships(organization_id,user_id)
    )`).run();
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS home_service_quotes (
      id TEXT PRIMARY KEY NOT NULL, organization_id TEXT NOT NULL, request_id TEXT NOT NULL,
      version INTEGER NOT NULL, currency TEXT NOT NULL DEFAULT 'EUR', total_amount_minor INTEGER NOT NULL,
      provider_amount_minor INTEGER NOT NULL, platform_fee_minor INTEGER NOT NULL,
      pricing_basis_object_key TEXT, status TEXT NOT NULL DEFAULT 'DRAFT', valid_until TEXT,
      reviewed_by_user_id TEXT, accepted_by_user_id TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      transition_token TEXT,
      UNIQUE (organization_id,id), UNIQUE (organization_id,request_id,version),
      FOREIGN KEY (organization_id,request_id) REFERENCES home_service_requests(organization_id,id),
      FOREIGN KEY (organization_id,reviewed_by_user_id) REFERENCES organization_memberships(organization_id,user_id),
      FOREIGN KEY (organization_id,accepted_by_user_id) REFERENCES organization_memberships(organization_id,user_id)
    )`).run();
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS home_service_events (
      id TEXT PRIMARY KEY NOT NULL, organization_id TEXT NOT NULL, request_id TEXT NOT NULL,
      actor_user_id TEXT, event_type TEXT NOT NULL, evidence_hash TEXT, metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (organization_id,request_id) REFERENCES home_service_requests(organization_id,id),
      FOREIGN KEY (organization_id,actor_user_id) REFERENCES organization_memberships(organization_id,user_id)
    )`).run();
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS home_service_provider_checks (
      id TEXT PRIMARY KEY NOT NULL, organization_id TEXT NOT NULL, provider_user_id TEXT NOT NULL,
      check_type TEXT NOT NULL, scope_code TEXT NOT NULL DEFAULT '*', outcome TEXT NOT NULL DEFAULT 'PENDING',
      evidence_object_key TEXT, checked_at TEXT, expires_at TEXT, reviewed_by_user_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`).run();
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS home_service_assignments (
      id TEXT PRIMARY KEY NOT NULL, organization_id TEXT NOT NULL, request_id TEXT NOT NULL,
      quote_id TEXT, provider_user_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'PROPOSED',
      proposed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, accepted_at TEXT, transition_token TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (organization_id,id),
      FOREIGN KEY (organization_id,request_id) REFERENCES home_service_requests(organization_id,id),
      FOREIGN KEY (organization_id,quote_id) REFERENCES home_service_quotes(organization_id,id),
      FOREIGN KEY (organization_id,provider_user_id) REFERENCES organization_memberships(organization_id,user_id)
    )`).run();
    await env.DB.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_home_service_active_assignment_provider
      ON home_service_assignments(organization_id,request_id,provider_user_id)
      WHERE status IN ('PROPOSED','ACCEPTED')`).run();
    await env.DB.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_home_service_one_accepted_assignment_per_request
      ON home_service_assignments(organization_id,request_id)
      WHERE status='ACCEPTED'`).run();
    await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS trg_runtime_home_service_assignment_eligibility
      BEFORE UPDATE OF status ON home_service_assignments
      WHEN NEW.status='ACCEPTED' AND NOT EXISTS (
        SELECT 1 FROM home_service_requests r
         WHERE r.organization_id=NEW.organization_id AND r.id=NEW.request_id
           AND r.status='ACCEPTED' AND r.safety_review_status='CLEARED'
           AND EXISTS (SELECT 1 FROM home_service_quotes q
             WHERE q.organization_id=NEW.organization_id AND q.id=NEW.quote_id
               AND q.request_id=NEW.request_id AND q.status='ACCEPTED')
           AND EXISTS (SELECT 1 FROM home_service_provider_checks c
             WHERE c.organization_id=NEW.organization_id AND c.provider_user_id=NEW.provider_user_id
               AND c.check_type='SKILL' AND c.scope_code=r.service_code AND c.outcome='PASS'
               AND c.expires_at IS NOT NULL AND date(c.expires_at)>=date('now'))
           AND EXISTS (SELECT 1 FROM home_service_provider_checks c
             WHERE c.organization_id=NEW.organization_id AND c.provider_user_id=NEW.provider_user_id
               AND c.check_type='INSURANCE' AND c.scope_code='*' AND c.outcome='PASS'
               AND c.expires_at IS NOT NULL AND date(c.expires_at)>=date('now'))
           AND EXISTS (SELECT 1 FROM home_service_provider_checks c
             WHERE c.organization_id=NEW.organization_id AND c.provider_user_id=NEW.provider_user_id
               AND c.check_type='IDENTITY' AND c.scope_code='*' AND c.outcome='PASS'
               AND c.expires_at IS NOT NULL AND date(c.expires_at)>=date('now'))
           AND EXISTS (SELECT 1 FROM home_service_provider_checks c
             WHERE c.organization_id=NEW.organization_id AND c.provider_user_id=NEW.provider_user_id
               AND c.check_type='RIGHT_TO_WORK' AND c.scope_code='*' AND c.outcome IN ('PASS','NOT_APPLICABLE')
               AND c.expires_at IS NOT NULL AND date(c.expires_at)>=date('now'))
      )
      BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_PROVIDER_NOT_ELIGIBLE'); END`).run();

    managerToken = await seedUser({ id: "hs-runtime-manager", role: "gerante", organizationId: "hs-runtime-org-a", organizationRole: "OWNER" });
    clientToken = await seedUser({ id: "hs-runtime-client", role: "client", organizationId: "hs-runtime-org-a", organizationRole: "CLIENT" });
    otherTenantClientToken = await seedUser({ id: "hs-runtime-client-b", role: "client", organizationId: "hs-runtime-org-b", organizationRole: "OWNER" });
    providerToken = await seedUser({ id: "hs-runtime-provider", role: "intervenant", organizationId: "hs-runtime-org-a", organizationRole: "INTERVENANT" });
  });

  it("creates an idempotent tenant-bound request and blocks a different tenant", async () => {
    const body = { service_code: "CLEANING", urgency: "NORMAL", idempotency_key: "runtime-home-request-001" };
    const created = await callApi({ token: clientToken, organizationId: "hs-runtime-org-a", path: "/api/home-services/requests", method: "POST", body });
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    expect(createdBody.request.organization_id).toBe("hs-runtime-org-a");
    expect(createdBody.request.client_user_id).toBe("hs-runtime-client");
    expect(createdBody.request.safety_review_status).toBe("PENDING");

    const replay = await callApi({ token: clientToken, organizationId: "hs-runtime-org-a", path: "/api/home-services/requests", method: "POST", body });
    expect(replay.status).toBe(200);
    expect((await replay.json()).idempotent_replay).toBe(true);

    const crossTenant = await callApi({ token: otherTenantClientToken, organizationId: "hs-runtime-org-a", path: "/api/home-services/requests", method: "POST", body: { ...body, idempotency_key: "runtime-home-request-002" } });
    expect(crossTenant.status).toBe(403);
  });

  it("serializes concurrent safety reviews and records exactly one transition event", async () => {
    const created = await callApi({
      token: clientToken, organizationId: "hs-runtime-org-a",
      path: "/api/home-services/requests", method: "POST",
      body: { service_code: "CLEANING", idempotency_key: "runtime-home-race-001" }
    });
    expect(created.status).toBe(201);
    const requestId = (await created.json()).request.id;
    const resolveManagerSession = async () => ({ user: { id: "hs-runtime-manager", role: "gerante" } });
    const resolveManagerTenant = async () => ({
      ok: true, tenant: { id: "hs-runtime-org-a", role: "OWNER" }
    });
    const review = () => handleHomeServicesRoute(new Request(
      `https://belybuz.test/api/home-services/requests/${requestId}/safety-review`,
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ decision: "CLEARED" }) }
    ), env, resolveManagerSession, resolveManagerTenant);
    const responses = await Promise.all([review(), review()]);
    expect(responses.map(response => response.status).sort()).toEqual([200, 409]);
    const events = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM home_service_events WHERE organization_id=? AND request_id=? AND event_type='SAFETY_REVIEW_CLEARED'"
    ).bind("hs-runtime-org-a", requestId).first();
    expect(Number(events?.n || 0)).toBe(1);
    const row = await env.DB.prepare(
      "SELECT safety_review_status,transition_token FROM home_service_requests WHERE organization_id=? AND id=?"
    ).bind("hs-runtime-org-a", requestId).first();
    expect(row.safety_review_status).toBe("CLEARED");
    expect(row.transition_token).toBeTruthy();
  });

  it("runs human safety review, qualification, quote issue and client acceptance", async () => {
    const requestRow = await env.DB.prepare(
      "SELECT id FROM home_service_requests WHERE organization_id=? AND client_user_id=? AND idempotency_key=?"
    ).bind("hs-runtime-org-a", "hs-runtime-client", "runtime-home-request-001").first();
    expect(requestRow?.id).toBeTruthy();

    const deniedReview = await callApi({
      token: clientToken, organizationId: "hs-runtime-org-a",
      path: `/api/home-services/requests/${requestRow.id}/safety-review`, method: "POST",
      body: { decision: "CLEARED" }
    });
    expect(deniedReview.status).toBe(403);

    const review = await callApi({
      token: managerToken, organizationId: "hs-runtime-org-a",
      path: `/api/home-services/requests/${requestRow.id}/safety-review`, method: "POST",
      body: { decision: "CLEARED" }
    });
    expect(review.status).toBe(200);

    const qualify = await callApi({
      token: managerToken, organizationId: "hs-runtime-org-a",
      path: `/api/home-services/requests/${requestRow.id}/qualify`, method: "POST"
    });
    expect(qualify.status).toBe(200);

    const draft = await callApi({
      token: managerToken, organizationId: "hs-runtime-org-a",
      path: `/api/home-services/requests/${requestRow.id}/quotes`, method: "POST",
      body: { total_amount_minor: 12000, provider_amount_minor: 9600, platform_fee_minor: 2400 }
    });
    expect(draft.status).toBe(201);
    const quoteId = (await draft.json()).quote.id;

    const issue = await callApi({
      token: managerToken, organizationId: "hs-runtime-org-a",
      path: `/api/home-services/quotes/${quoteId}/issue`, method: "POST"
    });
    expect(issue.status).toBe(200);

    const accept = await callApi({
      token: clientToken, organizationId: "hs-runtime-org-a",
      path: `/api/home-services/quotes/${quoteId}/accept`, method: "POST", body: {}
    });
    expect(accept.status).toBe(200);

    const final = await env.DB.prepare(
      `SELECT r.status AS request_status,q.status AS quote_status,q.accepted_by_user_id
         FROM home_service_requests r JOIN home_service_quotes q
           ON q.organization_id=r.organization_id AND q.request_id=r.id
        WHERE r.organization_id=? AND r.id=?`
    ).bind("hs-runtime-org-a", requestRow.id).first();
    expect(final.request_status).toBe("ACCEPTED");
    expect(final.quote_status).toBe("ACCEPTED");
    expect(final.accepted_by_user_id).toBe("hs-runtime-client");

    for (const [checkType, scopeCode, outcome] of [
      ["SKILL", "CLEANING", "PASS"],
      ["INSURANCE", "*", "PASS"],
      ["IDENTITY", "*", "PASS"],
      ["RIGHT_TO_WORK", "*", "PASS"]
    ]) {
      await env.DB.prepare(
        `INSERT INTO home_service_provider_checks
          (id,organization_id,provider_user_id,check_type,scope_code,outcome,checked_at,expires_at,reviewed_by_user_id)
         VALUES (?,?,?,?,?,?,datetime('now'),datetime('now','+30 days'),?)`
      ).bind(`check-${checkType.toLowerCase()}`, "hs-runtime-org-a", "hs-runtime-provider",
        checkType, scopeCode, outcome, "hs-runtime-manager").run();
    }

    const candidates = await callApi({
      token: managerToken, organizationId: "hs-runtime-org-a",
      path: `/api/home-services/requests/${requestRow.id}/candidates`
    });
    expect(candidates.status).toBe(200);
    const candidateBody = await candidates.json();
    expect(candidateBody.total).toBe(1);
    expect(candidateBody.candidates[0].user_id).toBe("hs-runtime-provider");
    expect(candidateBody.matching_mode).toBe("TENANT_AND_VERIFIED_SCOPE_ONLY");

    const proposedAssignment = await callApi({
      token: managerToken, organizationId: "hs-runtime-org-a",
      path: `/api/home-services/requests/${requestRow.id}/assignments`, method: "POST",
      body: { provider_user_id: "hs-runtime-provider" }
    });
    expect(proposedAssignment.status).toBe(201);
    const assignmentId = (await proposedAssignment.json()).assignment.id;
    const providerAccept = await callApi({
      token: providerToken, organizationId: "hs-runtime-org-a",
      path: `/api/home-services/assignments/${assignmentId}/accept`, method: "POST", body: {}
    });
    expect(providerAccept.status).toBe(200);
    const assignmentRow = await env.DB.prepare(
      "SELECT status,provider_user_id,transition_token FROM home_service_assignments WHERE organization_id=? AND id=?"
    ).bind("hs-runtime-org-a", assignmentId).first();
    expect(assignmentRow.status).toBe("ACCEPTED");
    expect(assignmentRow.provider_user_id).toBe("hs-runtime-provider");
    expect(assignmentRow.transition_token).toBeTruthy();

    await env.DB.prepare(
      `INSERT INTO home_service_provider_checks
        (id,organization_id,provider_user_id,check_type,scope_code,outcome,checked_at,expires_at,reviewed_by_user_id)
       VALUES ('check-skill-fail-later','hs-runtime-org-a','hs-runtime-provider','SKILL','CLEANING','FAIL',
               datetime('now','+1 minute'),datetime('now','+30 days'),'hs-runtime-manager')`
    ).run();
    const revoked = await callApi({
      token: managerToken, organizationId: "hs-runtime-org-a",
      path: `/api/home-services/requests/${requestRow.id}/candidates`
    });
    expect(revoked.status).toBe(200);
    expect((await revoked.json()).total).toBe(0);

    const providerDenied = await callApi({
      token: providerToken, organizationId: "hs-runtime-org-a",
      path: `/api/home-services/requests/${requestRow.id}/candidates`
    });
    expect(providerDenied.status).toBe(403);
  });
});
