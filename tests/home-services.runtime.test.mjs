import { beforeAll, describe, expect, it } from "vitest";
import { env, exports } from "cloudflare:workers";

// Canonical Preview migration integrity is also asserted by the exact-head workflow.
const worker = exports.default;
const ORIGIN = "https://83a36d32.prochelia.pages.dev";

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
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS security_rate_limits (
      id TEXT PRIMARY KEY, bucket TEXT NOT NULL, subject_hash TEXT NOT NULL,
      window_start TEXT NOT NULL, request_count INTEGER NOT NULL DEFAULT 0,
      UNIQUE(bucket,subject_hash,window_start)
    )`).run();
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
      idempotency_key TEXT NOT NULL, reviewed_by_user_id TEXT, accepted_by_user_id TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (organization_id,id), UNIQUE (organization_id,request_id,version),
      UNIQUE (organization_id,request_id,idempotency_key),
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

    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS home_service_availability_slots (
      id TEXT PRIMARY KEY NOT NULL, organization_id TEXT NOT NULL, provider_user_id TEXT NOT NULL,
      service_code TEXT NOT NULL DEFAULT '*', starts_at TEXT NOT NULL, ends_at TEXT NOT NULL,
      idempotency_key TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'OPEN'
        CHECK (status IN ('OPEN','HELD','BOOKED','CANCELLED')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (organization_id,id), UNIQUE (organization_id,provider_user_id,idempotency_key),
      FOREIGN KEY (organization_id) REFERENCES organizations(id),
      FOREIGN KEY (organization_id,provider_user_id) REFERENCES organization_memberships(organization_id,user_id),
      CHECK (ends_at > starts_at)
    )`).run();
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS home_service_assignments (
      id TEXT PRIMARY KEY NOT NULL, organization_id TEXT NOT NULL, request_id TEXT NOT NULL,
      quote_id TEXT, provider_user_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'PROPOSED'
        CHECK (status IN ('PROPOSED','ACCEPTED','DECLINED','CANCELLED','REPLACED')),
      proposed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, accepted_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, availability_slot_id TEXT,
      proposed_by_user_id TEXT, responded_at TEXT, responded_by_user_id TEXT, idempotency_key TEXT,
      UNIQUE (organization_id,id),
      FOREIGN KEY (organization_id,request_id) REFERENCES home_service_requests(organization_id,id),
      FOREIGN KEY (organization_id,quote_id) REFERENCES home_service_quotes(organization_id,id),
      FOREIGN KEY (organization_id,provider_user_id) REFERENCES organization_memberships(organization_id,user_id)
    )`).run();
    await env.DB.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS runtime_home_assignment_idempotency
      ON home_service_assignments(organization_id,request_id,idempotency_key) WHERE idempotency_key IS NOT NULL`).run();
    await env.DB.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS runtime_home_one_active_assignment
      ON home_service_assignments(organization_id,request_id) WHERE status IN ('PROPOSED','ACCEPTED')`).run();
    await env.DB.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS runtime_home_one_active_slot
      ON home_service_assignments(organization_id,availability_slot_id)
      WHERE availability_slot_id IS NOT NULL AND status IN ('PROPOSED','ACCEPTED')`).run();
    await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS runtime_home_slot_provider
      BEFORE INSERT ON home_service_availability_slots
      WHEN NOT EXISTS (SELECT 1 FROM organization_memberships m
        WHERE m.organization_id=NEW.organization_id AND m.user_id=NEW.provider_user_id
          AND m.status='ACTIVE' AND m.role='INTERVENANT')
      BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_AVAILABILITY_ACTIVE_PROVIDER_REQUIRED'); END`).run();
    await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS runtime_home_slot_no_overlap
      BEFORE INSERT ON home_service_availability_slots
      WHEN EXISTS (SELECT 1 FROM home_service_availability_slots s
        WHERE s.organization_id=NEW.organization_id AND s.provider_user_id=NEW.provider_user_id
          AND s.status<>'CANCELLED' AND julianday(NEW.starts_at)<julianday(s.ends_at) AND julianday(NEW.ends_at)>julianday(s.starts_at))
      BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_AVAILABILITY_OVERLAP'); END`).run();
    await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS runtime_home_slot_transitions
      BEFORE UPDATE OF status ON home_service_availability_slots
      WHEN NOT ((OLD.status='OPEN' AND NEW.status IN ('HELD','CANCELLED')) OR
        (OLD.status='HELD' AND NEW.status IN ('OPEN','BOOKED','CANCELLED')) OR
        (OLD.status IN ('BOOKED','CANCELLED') AND NEW.status=OLD.status))
      BEGIN SELECT RAISE(ABORT,'INVALID_HOME_SERVICE_AVAILABILITY_STATUS_TRANSITION'); END`).run();
    await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS runtime_home_slot_no_delete
      BEFORE DELETE ON home_service_availability_slots
      BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_AVAILABILITY_HISTORY_RETAINED'); END`).run();
    await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS runtime_home_assignment_proposal_guard
      BEFORE INSERT ON home_service_assignments
      WHEN NEW.proposed_by_user_id IS NULL OR NEW.idempotency_key IS NULL
        OR length(trim(NEW.idempotency_key))<8 OR NEW.availability_slot_id IS NULL
        OR NOT EXISTS (SELECT 1 FROM organization_memberships m
          WHERE m.organization_id=NEW.organization_id AND m.user_id=NEW.proposed_by_user_id
            AND m.status='ACTIVE' AND m.role IN ('OWNER','ADMIN','MANAGER'))
        OR NOT EXISTS (SELECT 1 FROM home_service_requests r JOIN home_service_quotes q
          ON q.organization_id=r.organization_id AND q.request_id=r.id
          WHERE r.organization_id=NEW.organization_id AND r.id=NEW.request_id
            AND r.status='ACCEPTED' AND r.safety_review_status='CLEARED'
            AND q.id=NEW.quote_id AND q.status='ACCEPTED')
        OR NOT EXISTS (SELECT 1 FROM home_service_availability_slots s
          WHERE s.organization_id=NEW.organization_id AND s.id=NEW.availability_slot_id
            AND s.provider_user_id=NEW.provider_user_id AND s.status='OPEN'
            AND (s.service_code='*' OR s.service_code=(SELECT service_code FROM home_service_requests
              WHERE organization_id=NEW.organization_id AND id=NEW.request_id)))
      BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_ASSIGNMENT_PROPOSAL_INVALID'); END`).run();
    await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS runtime_home_assignment_hold_slot
      AFTER INSERT ON home_service_assignments
      BEGIN UPDATE home_service_availability_slots SET status='HELD',updated_at=CURRENT_TIMESTAMP
        WHERE organization_id=NEW.organization_id AND id=NEW.availability_slot_id AND status='OPEN'; END`).run();
    await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS runtime_home_assignment_response
      BEFORE UPDATE OF status ON home_service_assignments
      WHEN NEW.status IN ('ACCEPTED','DECLINED') AND OLD.status='PROPOSED'
        AND (NEW.responded_at IS NULL OR NEW.responded_by_user_id IS NULL
          OR NEW.responded_by_user_id<>NEW.provider_user_id)
      BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_PROVIDER_RESPONSE_REQUIRED'); END`).run();
    await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS runtime_home_assignment_slot_accept
      AFTER UPDATE OF status ON home_service_assignments
      WHEN NEW.status='ACCEPTED' AND OLD.status='PROPOSED'
      BEGIN UPDATE home_service_availability_slots SET status='BOOKED',updated_at=CURRENT_TIMESTAMP
        WHERE organization_id=NEW.organization_id AND id=NEW.availability_slot_id AND status='HELD'; END`).run();
    await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS runtime_home_assignment_slot_release
      AFTER UPDATE OF status ON home_service_assignments
      WHEN NEW.status IN ('DECLINED','CANCELLED','REPLACED') AND OLD.status='PROPOSED'
      BEGIN UPDATE home_service_availability_slots SET status='OPEN',updated_at=CURRENT_TIMESTAMP
        WHERE organization_id=NEW.organization_id AND id=NEW.availability_slot_id AND status='HELD'; END`).run();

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
      body: { total_amount_minor: 12000, provider_amount_minor: 9600, platform_fee_minor: 2400, idempotency_key: "runtime-quote-draft-001" }
    });
    expect(draft.status).toBe(201);
    const quoteId = (await draft.json()).quote.id;
    const draftReplay = await callApi({
      token: managerToken, organizationId: "hs-runtime-org-a",
      path: `/api/home-services/requests/${requestRow.id}/quotes`, method: "POST",
      body: { total_amount_minor: 12000, provider_amount_minor: 9600, platform_fee_minor: 2400, idempotency_key: "runtime-quote-draft-001" }
    });
    expect(draftReplay.status).toBe(200);
    expect((await draftReplay.json()).quote.id).toBe(quoteId);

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

    const slotStart = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    slotStart.setUTCMinutes(0, 0, 0);
    const slotEnd = new Date(slotStart.getTime() + 2 * 60 * 60 * 1000);
    const availability = await callApi({
      token: providerToken, organizationId: "hs-runtime-org-a",
      path: "/api/home-services/me/availability", method: "POST",
      body: { service_code: "CLEANING", starts_at: slotStart.toISOString(),
        ends_at: slotEnd.toISOString(), idempotency_key: "runtime-provider-slot-001" }
    });
    expect(availability.status).toBe(201);
    const slotId = (await availability.json()).slot.id;

    // SQLite/D1 compares instants, not ISO timestamp strings. The same instant
    // expressed with +02:00 must collide with the UTC slot above.
    const asPlusTwo = (date) =>
      `${new Date(date.getTime() + 2 * 60 * 60 * 1000).toISOString().slice(0, 19)}+02:00`;
    const overlapStart = new Date(slotStart.getTime() + 30 * 60 * 1000);
    const overlapEnd = new Date(slotStart.getTime() + 90 * 60 * 1000);
    await expect(env.DB.prepare(
      `INSERT INTO home_service_availability_slots
        (id,organization_id,provider_user_id,service_code,starts_at,ends_at,idempotency_key,status)
       VALUES (?,?,?,?,?,?,?,'OPEN')`
    ).bind("runtime-overlap-offset", "hs-runtime-org-a", "hs-runtime-provider", "CLEANING",
      asPlusTwo(overlapStart), asPlusTwo(overlapEnd), "runtime-overlap-offset-001").run()
    ).rejects.toThrow(/HOME_SERVICE_AVAILABILITY_OVERLAP/);

    // Strict interval boundaries permit an adjacent, non-overlapping slot.
    const adjacentEnd = new Date(slotEnd.getTime() + 60 * 60 * 1000);
    await env.DB.prepare(
      `INSERT INTO home_service_availability_slots
        (id,organization_id,provider_user_id,service_code,starts_at,ends_at,idempotency_key,status)
       VALUES (?,?,?,?,?,?,?,'OPEN')`
    ).bind("runtime-adjacent-slot", "hs-runtime-org-a", "hs-runtime-provider", "CLEANING",
      slotEnd.toISOString(), adjacentEnd.toISOString(), "runtime-adjacent-slot-001").run();

    // Updating an existing slot into the occupied interval must also fail.
    await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS runtime_home_slot_no_overlap_update
      BEFORE UPDATE OF starts_at,ends_at ON home_service_availability_slots
      WHEN EXISTS (SELECT 1 FROM home_service_availability_slots s
        WHERE s.id<>NEW.id AND s.organization_id=NEW.organization_id
          AND s.provider_user_id=NEW.provider_user_id AND s.status<>'CANCELLED'
          AND julianday(NEW.starts_at)<julianday(s.ends_at)
          AND julianday(NEW.ends_at)>julianday(s.starts_at))
      BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_AVAILABILITY_OVERLAP'); END`).run();
    await expect(env.DB.prepare(
      "UPDATE home_service_availability_slots SET starts_at=?,ends_at=? WHERE organization_id=? AND id=?"
    ).bind(overlapStart.toISOString(), overlapEnd.toISOString(), "hs-runtime-org-a", "runtime-adjacent-slot").run()
    ).rejects.toThrow(/HOME_SERVICE_AVAILABILITY_OVERLAP/);

    const proposalPreflight = await env.DB.prepare(
      `SELECT r.status AS request_status,r.safety_review_status,q.status AS quote_status,
              s.status AS slot_status,s.provider_user_id AS slot_provider,s.service_code AS slot_service,
              owner.role AS manager_role,owner.status AS manager_membership_status,
              provider.role AS provider_role,provider.status AS provider_membership_status
         FROM home_service_requests r
         JOIN home_service_quotes q ON q.organization_id=r.organization_id AND q.request_id=r.id AND q.id=?
         JOIN home_service_availability_slots s ON s.organization_id=r.organization_id AND s.id=?
         JOIN organization_memberships owner ON owner.organization_id=r.organization_id AND owner.user_id=?
         JOIN organization_memberships provider ON provider.organization_id=r.organization_id AND provider.user_id=?
        WHERE r.organization_id=? AND r.id=?`
    ).bind(quoteId, slotId, "hs-runtime-manager", "hs-runtime-provider", "hs-runtime-org-a", requestRow.id).first();
    expect(proposalPreflight).toEqual({
      request_status: "ACCEPTED", safety_review_status: "CLEARED", quote_status: "ACCEPTED",
      slot_status: "OPEN", slot_provider: "hs-runtime-provider", slot_service: "CLEANING",
      manager_role: "OWNER", manager_membership_status: "ACTIVE",
      provider_role: "INTERVENANT", provider_membership_status: "ACTIVE"
    });

    const proposal = await callApi({
      token: managerToken, organizationId: "hs-runtime-org-a",
      path: `/api/home-services/requests/${requestRow.id}/assignments`, method: "POST",
      body: { provider_user_id: "hs-runtime-provider", availability_slot_id: slotId,
        quote_id: quoteId, idempotency_key: "runtime-assignment-001" }
    });
    const proposalPayload = await proposal.json();
    if (proposal.status !== 201) throw new Error("PROPOSAL_RESPONSE " + proposal.status + " " + JSON.stringify(proposalPayload));
    expect(proposal.status).toBe(201);
    const assignmentId = proposalPayload.assignment.id;
    const inbox = await callApi({
      token: providerToken, organizationId: "hs-runtime-org-a",
      path: "/api/home-services/me/assignments"
    });
    expect(inbox.status).toBe(200);
    expect((await inbox.json()).assignments.map((item) => item.id)).toContain(assignmentId);

    const inboxOtherTenant = await callApi({
      token: providerToken, organizationId: "hs-runtime-org-b",
      path: "/api/home-services/me/assignments"
    });
    expect(inboxOtherTenant.status).toBe(403);

    const heldSlot = await env.DB.prepare(
      "SELECT status FROM home_service_availability_slots WHERE organization_id=? AND id=?"
    ).bind("hs-runtime-org-a", slotId).first();
    expect(heldSlot.status).toBe("HELD");

    const providerAccept = await callApi({
      token: providerToken, organizationId: "hs-runtime-org-a",
      path: `/api/home-services/assignments/${assignmentId}/respond`, method: "POST",
      body: { decision: "ACCEPTED" }
    });
    expect(providerAccept.status).toBe(200);
    const bookedSlot = await env.DB.prepare(
      "SELECT status FROM home_service_availability_slots WHERE organization_id=? AND id=?"
    ).bind("hs-runtime-org-a", slotId).first();
    expect(bookedSlot.status).toBe("BOOKED");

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
  
  it("serializes two concurrent visit status requests with one audit and one notification", async () => {
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS home_service_visits (
      id TEXT PRIMARY KEY NOT NULL, organization_id TEXT NOT NULL, request_id TEXT NOT NULL,
      assignment_id TEXT NOT NULL, scheduled_start_at TEXT NOT NULL, scheduled_end_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'SCHEDULED', started_at TEXT, completed_at TEXT,
      UNIQUE (organization_id,id),
      FOREIGN KEY (organization_id,request_id) REFERENCES home_service_requests(organization_id,id),
      FOREIGN KEY (organization_id,assignment_id) REFERENCES home_service_assignments(organization_id,id)
    )`).run();
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS notification_outbox (
      id TEXT PRIMARY KEY NOT NULL, channel TEXT NOT NULL, recipient_ref TEXT,
      template TEXT NOT NULL, payload_json TEXT NOT NULL, status TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`).run();
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS home_service_visit_idempotency (
      id TEXT PRIMARY KEY NOT NULL, organization_id TEXT NOT NULL, actor_user_id TEXT NOT NULL,
      operation TEXT NOT NULL CHECK (operation='VISIT_STATUS'), resource_id TEXT NOT NULL,
      idempotency_key TEXT NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 8 AND 200),
      request_hash TEXT NOT NULL CHECK (length(request_hash)=64), response_json TEXT NOT NULL CHECK (json_valid(response_json)),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (organization_id,actor_user_id,operation,resource_id,idempotency_key),
      FOREIGN KEY (organization_id,resource_id) REFERENCES home_service_visits(organization_id,id) ON DELETE RESTRICT,
      FOREIGN KEY (organization_id,actor_user_id) REFERENCES organization_memberships(organization_id,user_id) ON DELETE RESTRICT
    )`).run();

    const assignment = await env.DB.prepare(
      `SELECT r.id AS request_id,a.id AS assignment_id,a.provider_user_id,r.client_user_id
         FROM home_service_requests r
         JOIN home_service_assignments a
           ON a.organization_id=r.organization_id AND a.request_id=r.id
        WHERE r.organization_id=? AND r.client_user_id=? AND a.status='ACCEPTED'
        LIMIT 1`
    ).bind("hs-runtime-org-a", "hs-runtime-client").first();
    expect(assignment?.assignment_id).toBeTruthy();

    await env.DB.prepare(
      "UPDATE home_service_requests SET status='SCHEDULED' WHERE organization_id=? AND id=?"
    ).bind("hs-runtime-org-a", assignment.request_id).run();

    const visitId = "hs-runtime-visit-concurrent";
    await env.DB.prepare(
      `INSERT INTO home_service_visits
        (id,organization_id,request_id,assignment_id,scheduled_start_at,scheduled_end_at,status)
       VALUES (?,?,?,?,?,?, 'SCHEDULED')`
    ).bind(visitId, "hs-runtime-org-a", assignment.request_id, assignment.assignment_id,
      "2027-01-20T10:00:00.000Z", "2027-01-20T11:00:00.000Z").run();

    const request = () => callApi({
      token: providerToken,
      organizationId: "hs-runtime-org-a",
      path: `/api/home-services/visits/${visitId}/status`,
      method: "POST",
      body: { status: "PROVIDER_ON_SITE", idempotency_key: "runtime-visit-transition-same-key-001" }
    });
    const responses = await Promise.all([request(), request()]);
    const statuses = responses.map((response) => response.status).sort((a,b) => a-b);
    const responseDetails = await Promise.all(responses.map(async (response) => ({
      status: response.status,
      body: (await response.clone().text()).slice(0, 1000)
    })));
    expect(statuses, `Concurrent visit transition responses: ${JSON.stringify(responseDetails)}`).toEqual([200,200]);

    const visit = await env.DB.prepare(
      "SELECT status,started_at FROM home_service_visits WHERE organization_id=? AND id=?"
    ).bind("hs-runtime-org-a", visitId).first();
    expect(visit.status).toBe("PROVIDER_ON_SITE");
    expect(visit.started_at).toBeTruthy();

    const audit = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM home_service_events WHERE organization_id=? AND request_id=? AND event_type='VISIT_PROVIDER_ON_SITE' AND metadata_json LIKE ?"
    ).bind("hs-runtime-org-a", assignment.request_id, `%${visitId}%`).first();
    expect(Number(audit.count)).toBe(1);

    const notifications = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM notification_outbox WHERE template='HOME_SERVICE_VISIT_STATUS_UPDATED' AND payload_json LIKE ?"
    ).bind(`%${visitId}%`).first();
    expect(Number(notifications.count)).toBe(1);
  });

  it("allows only one winner when provider arrival races manager cancellation", async () => {
    const assignment = await env.DB.prepare(
      `SELECT r.id AS request_id,a.id AS assignment_id
         FROM home_service_requests r
         JOIN home_service_assignments a
           ON a.organization_id=r.organization_id AND a.request_id=r.id
        WHERE r.organization_id=? AND r.client_user_id=? AND a.status='ACCEPTED'
        LIMIT 1`
    ).bind("hs-runtime-org-a", "hs-runtime-client").first();
    expect(assignment?.assignment_id).toBeTruthy();

    await env.DB.prepare(
      "UPDATE home_service_requests SET status='SCHEDULED' WHERE organization_id=? AND id=?"
    ).bind("hs-runtime-org-a", assignment.request_id).run();

    const visitId = "hs-runtime-visit-competing-targets";
    await env.DB.prepare(
      `INSERT INTO home_service_visits
        (id,organization_id,request_id,assignment_id,scheduled_start_at,scheduled_end_at,status)
       VALUES (?,?,?,?,?,?, 'SCHEDULED')`
    ).bind(visitId, "hs-runtime-org-a", assignment.request_id, assignment.assignment_id,
      "2027-01-21T10:00:00.000Z", "2027-01-21T11:00:00.000Z").run();

    const providerArrival = () => callApi({
      token: providerToken,
      organizationId: "hs-runtime-org-a",
      path: `/api/home-services/visits/${visitId}/status`,
      method: "POST",
      body: { status: "PROVIDER_ON_SITE", idempotency_key: "runtime-visit-provider-arrival-001" }
    });
    const managerCancellation = () => callApi({
      token: managerToken,
      organizationId: "hs-runtime-org-a",
      path: `/api/home-services/visits/${visitId}/status`,
      method: "POST",
      body: { status: "CANCELLED", idempotency_key: "runtime-visit-manager-cancel-001" }
    });

    const responses = await Promise.all([providerArrival(), managerCancellation()]);
    const details = await Promise.all(responses.map(async response => ({
      status: response.status,
      body: (await response.clone().text()).slice(0, 1000)
    })));
    expect(responses.filter(response => response.status === 200)).toHaveLength(1);
    expect(responses.filter(response => response.status === 409)).toHaveLength(1);

    const visit = await env.DB.prepare(
      "SELECT status FROM home_service_visits WHERE organization_id=? AND id=?"
    ).bind("hs-runtime-org-a", visitId).first();
    expect(["PROVIDER_ON_SITE", "CANCELLED"]).toContain(visit.status);

    const audit = await env.DB.prepare(
      `SELECT COUNT(*) AS count FROM home_service_events
        WHERE organization_id=? AND request_id=?
          AND event_type IN ('VISIT_PROVIDER_ON_SITE','VISIT_CANCELLED')
          AND metadata_json LIKE ?`
    ).bind("hs-runtime-org-a", assignment.request_id, `%${visitId}%`).first();
    expect(Number(audit.count), JSON.stringify(details)).toBe(1);

    const notifications = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM notification_outbox WHERE template='HOME_SERVICE_VISIT_STATUS_UPDATED' AND payload_json LIKE ?"
    ).bind(`%${visitId}%`).first();
    expect(Number(notifications.count)).toBe(1);
  });
});
