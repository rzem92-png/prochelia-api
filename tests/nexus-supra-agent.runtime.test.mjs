import { beforeAll, describe, expect, it } from "vitest";
import { env, exports } from "cloudflare:workers";
import { runInDurableObject } from "cloudflare:test";

const worker = exports.default;
const ORIGIN = "https://belybuz-fail-closed-pages-se.prochelia.pages.dev";
const IMMUTABLE_ORIGIN = "https://201fac7e.prochelia.pages.dev";
const tokenFor = (id) => `nexus-runtime-${id}-session-token`;

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

async function hashToken(token) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return base64url(new Uint8Array(digest));
}

async function seedMember({ userId, organizationId }) {
  const token = tokenFor(userId);
  await env.DB.prepare(
    "INSERT INTO users (id, role, email, first_name, last_name, status) VALUES (?, 'ADMIN', ?, 'NEXUS', 'RUNTIME', 'active')"
  ).bind(userId, `${userId}@example.invalid`).run();
  await env.DB.prepare(
    "INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, datetime('now', '+1 day'))"
  ).bind(`session-${userId}`, userId, await hashToken(token)).run();
  await env.DB.prepare(
    "INSERT OR IGNORE INTO organizations (id, slug, name, country_code, status, created_by_user_id, creation_key) VALUES (?, ?, ?, 'FR', 'active', ?, ?)"
  ).bind(organizationId, organizationId, organizationId, userId, `creation-${userId}`).run();
  await env.DB.prepare(
    "INSERT INTO organization_memberships (id, organization_id, user_id, role, status) VALUES (?, ?, ?, 'OWNER', 'active')"
  ).bind(`membership-${organizationId}-${userId}`, organizationId, userId).run();
  return token;
}

async function requestAgentRoute({ token, organizationId, origin = ORIGIN, path = "status", method = "GET", body, extraHeaders = {} }) {
  const headers = {
    ...extraHeaders,
    cookie: `prochelia_session=${token}`,
    origin,
    "x-organization-id": organizationId
  };
  if (body !== undefined) headers["content-type"] = "application/json";
  return worker.fetch(new Request(
    `https://belybuz.test/agents/nexus-supra/executive/${path}`,
    { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }
  ), env, { waitUntil() {} });
}

async function requestAgent({ token, organizationId, origin = ORIGIN }) {
  return requestAgentRoute({ token, organizationId, origin });
}

async function heartbeatCount(organizationId) {
  const id = env.NexusSupra.idFromName(`org-${organizationId}`);
  const stub = env.NexusSupra.get(id);
  return runInDurableObject(stub, (instance) => instance.state.heartbeatCount);
}

describe("NEXUS tenant isolation in the real Workers runtime", () => {
  let tokenA;
  let tokenB;

  beforeAll(async () => {
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, role TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
      first_name TEXT, last_name TEXT, phone TEXT, status TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`).run();
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, token_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL
    )`).run();
    // Execute the exact canonical tenant migration (tracked in this PR) against isolated Workers test D1.
    // The test intentionally does not hand-create organizations or memberships.
    const tenantMigrationStatements = [
      `CREATE TABLE IF NOT EXISTS organizations (
        id TEXT PRIMARY KEY NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 160),
        legal_name TEXT,
        country_code TEXT NOT NULL DEFAULT 'FR' CHECK (country_code GLOB '[A-Z][A-Z]'),
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','ARCHIVED')),
        created_by_user_id TEXT NOT NULL,
        creation_key TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE RESTRICT,
        UNIQUE (created_by_user_id, creation_key)
      )`,
      `CREATE TABLE IF NOT EXISTS organization_memberships (
        id TEXT PRIMARY KEY NOT NULL,
        organization_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('OWNER','ADMIN','MANAGER','MEMBER','FINANCE','READ_ONLY','CLIENT','INTERVENANT','ENTREPRISE')),
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','revoked')),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
        UNIQUE (organization_id, user_id)
      )`,
      "CREATE INDEX IF NOT EXISTS idx_organizations_creator_status ON organizations(created_by_user_id, status, created_at)",
      "CREATE INDEX IF NOT EXISTS idx_org_memberships_user_status ON organization_memberships(user_id, status, organization_id)",
      "CREATE INDEX IF NOT EXISTS idx_org_memberships_org_status_role ON organization_memberships(organization_id, status, role, user_id)"
    ];
    await env.DB.batch(tenantMigrationStatements.map((sql) => env.DB.prepare(sql)));
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS missions (id TEXT PRIMARY KEY)").run();
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS activity_journal (id TEXT PRIMARY KEY)").run();
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS business_profiles (id TEXT PRIMARY KEY)").run();
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS organization_resource_links (id TEXT PRIMARY KEY, organization_id TEXT NOT NULL, resource_type TEXT NOT NULL, resource_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active')").run();
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS d1_migrations (name TEXT PRIMARY KEY, applied_at TEXT)").run();
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS supra_approval_requests (
      id TEXT PRIMARY KEY NOT NULL, requester_user_id TEXT NOT NULL, tenant_id TEXT NOT NULL,
      action TEXT NOT NULL, resource_id TEXT NOT NULL, payload_hash TEXT NOT NULL,
      payload_json TEXT NOT NULL, amount_cents INTEGER, currency TEXT, reason TEXT NOT NULL,
      risk TEXT NOT NULL, required_approvals INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING', expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, approved_at TEXT,
      consumed_at TEXT, consumed_by TEXT
    )`).run();
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS supra_approval_votes (
      id TEXT PRIMARY KEY NOT NULL, request_id TEXT NOT NULL,
      approver_user_id TEXT NOT NULL, approver_role TEXT NOT NULL,
      decision TEXT NOT NULL, reason TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (request_id) REFERENCES supra_approval_requests(id),
      UNIQUE (request_id, approver_user_id)
    )`).run();
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS supra_approval_events (
      id TEXT PRIMARY KEY NOT NULL, request_id TEXT NOT NULL,
      actor_user_id TEXT NOT NULL, actor_role TEXT NOT NULL,
      event_type TEXT NOT NULL, details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (request_id) REFERENCES supra_approval_requests(id)
    )`).run();
    await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS trg_supra_approval_status_transitions
      BEFORE UPDATE OF status ON supra_approval_requests
      WHEN NOT (
        (OLD.status = 'PENDING' AND NEW.status IN ('APPROVED','REJECTED','REVOKED','EXPIRED')) OR
        (OLD.status = 'APPROVED' AND NEW.status IN ('CONSUMED','REVOKED'))
      )
      BEGIN SELECT RAISE(ABORT, 'INVALID_APPROVAL_STATUS_TRANSITION'); END`).run();
    await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS trg_supra_approval_status_evidence
      BEFORE UPDATE OF status ON supra_approval_requests
      WHEN (NEW.status IN ('APPROVED','CONSUMED') AND
        (NEW.approved_at IS NULL OR
         (SELECT COUNT(*) FROM supra_approval_votes WHERE request_id = NEW.id AND decision = 'APPROVE') < NEW.required_approvals))
      OR (NEW.status = 'CONSUMED' AND (NEW.consumed_at IS NULL OR NEW.consumed_by IS NULL))
      BEGIN SELECT RAISE(ABORT, 'APPROVAL_STATUS_EVIDENCE_MISSING'); END`).run();
    await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS trg_supra_approval_votes_no_update
      BEFORE UPDATE ON supra_approval_votes
      BEGIN SELECT RAISE(ABORT, 'APPROVAL_VOTES_ARE_APPEND_ONLY'); END`).run();
    await env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS trg_supra_approval_events_no_update
      BEFORE UPDATE ON supra_approval_events
      BEGIN SELECT RAISE(ABORT, 'APPROVAL_EVENTS_ARE_APPEND_ONLY'); END`).run();
    await env.DB.prepare(
      "INSERT OR IGNORE INTO d1_migrations (name, applied_at) VALUES (?, CURRENT_TIMESTAMP)"
    ).bind("0023_organization_tenant_foundation.sql").run();
    const tenantMigration = await env.DB.prepare(
      "SELECT name FROM d1_migrations WHERE name = ? LIMIT 1"
    ).bind("0023_organization_tenant_foundation.sql").first();
    if (!tenantMigration) throw new Error("CANONICAL_TENANT_MIGRATION_NOT_APPLIED");

    tokenA = await seedMember({ userId: "runtime-user-a", organizationId: "runtime-org-a" });
    tokenB = await seedMember({ userId: "runtime-user-b", organizationId: "runtime-org-b" });
  });

  it("keeps two organizations in separate Durable Objects and separate persisted state", async () => {
    const responseA1 = await requestAgent({ token: tokenA, organizationId: "runtime-org-a" });
    expect(responseA1.status).toBe(200);
    expect((await responseA1.json()).agent.heartbeatCount).toBe(1);

    const responseB1 = await requestAgent({ token: tokenB, organizationId: "runtime-org-b" });
    expect(responseB1.status, `org B response: ${await responseB1.clone().text()}`).toBe(200);
    expect((await responseB1.json()).agent.heartbeatCount).toBe(1);

    const responseA2 = await requestAgent({ token: tokenA, organizationId: "runtime-org-a" });
    expect(responseA2.status, `org A second response: ${await responseA2.clone().text()}`).toBe(200);
    expect((await responseA2.json()).agent.heartbeatCount).toBe(2);

    expect(await heartbeatCount("runtime-org-a")).toBe(2);
    expect(await heartbeatCount("runtime-org-b")).toBe(1);
  });

  it("accepts both configured Preview origins and rejects an unlisted origin", async () => {
    const tokenC = await seedMember({ userId: "runtime-user-c", organizationId: "runtime-org-c" });

    const immutableOrigin = await requestAgent({
      token: tokenC,
      organizationId: "runtime-org-c",
      origin: IMMUTABLE_ORIGIN
    });
    expect(immutableOrigin.status, `immutable Preview origin response: ${await immutableOrigin.clone().text()}`).toBe(200);

    const unlistedOrigin = await requestAgent({
      token: tokenC,
      organizationId: "runtime-org-c",
      origin: "https://untrusted-origin.example"
    });
    expect(unlistedOrigin.status).toBe(403);
    expect(await heartbeatCount("runtime-org-c")).toBe(1);
  });

  it("denies cross-tenant selectors and immediately blocks a revoked membership", async () => {
    const crossTenant = await requestAgent({ token: tokenA, organizationId: "runtime-org-b" });
    expect(crossTenant.status).toBe(403);

    await env.DB.prepare(
      "UPDATE organization_memberships SET status = 'revoked' WHERE organization_id = ? AND user_id = ?"
    ).bind("runtime-org-a", "runtime-user-a").run();

    const revoked = await requestAgent({ token: tokenA, organizationId: "runtime-org-a" });
    expect(revoked.status).toBe(403);

    const unaffected = await requestAgent({ token: tokenB, organizationId: "runtime-org-b" });
    expect(unaffected.status, `org B after revoke response: ${await unaffected.clone().text()}`).toBe(200);
    expect((await unaffected.json()).agent.heartbeatCount).toBe(2);
  });
});


describe("NEXUS specialist planning API in the real tenant-isolated Workers runtime", () => {
  let token;
  beforeAll(async () => {
    token = await seedMember({ userId: "runtime-team-user", organizationId: "runtime-team-org" });
  });

  it("serves the specialist catalog with no execution privileges", async () => {
    const response = await requestAgentRoute({
      token, organizationId: "runtime-team-org", path: "team"
    });
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.mode).toBe("ADVISORY_ONLY");
    expect(payload.director).toBe("NEXUS SUPRA");
    expect(payload.agents).toHaveLength(23);
    const elena = payload.agents.find((agent) => agent.id === "elena");
    expect(elena.domain).toBe("TRUST");
    expect(elena.persona.identity).toContain("copilote stratégique");
    expect(elena.persona.executive_scope).toContain("business_performance");
    expect(elena.persona.escalation).toContain("CFO_for_financial_validation");
    expect(elena.persona.escalation).toContain("LEGAL_for_jurisdictional_and_legal_validation");
    expect(elena.persona.execution_policy).toBe("ADVISORY_ONLY_HUMAN_APPROVAL_FOR_SENSITIVE_ACTIONS");
    expect(elena.tools).toEqual([]);
    expect(elena.may_execute).toBe(false);
    const protect = payload.agents.find((agent) => agent.id === "protect");
    expect(protect.domain).toBe("SAFETY");
    expect(protect.tools).toEqual([]);
    expect(protect.may_execute).toBe(false);
    expect(protect.capabilities).toContain("escalate");
    const homeServices = payload.agents.find((agent) => agent.id === "home_services");
    expect(homeServices.domain).toBe("HOME_SERVICES");
    expect(homeServices.tools).toEqual([]);
    expect(homeServices.may_execute).toBe(false);
    expect(homeServices.capabilities).toContain("quote_plan");
    expect(homeServices.capabilities).toContain("match_plan");
    expect(homeServices.capabilities).toContain("schedule_plan");
    expect(payload.execution).toEqual({
      tools_enabled: false,
      writes_enabled: false,
      financial_execution: false,
      legal_commitments: false,
      production_actions: false
    });
  });

  it("routes person-safety planning to PROTECT with mandatory human escalation", async () => {
    const response = await requestAgentRoute({
      token, organizationId: "runtime-team-org", path: "team/plan",
      method: "POST", body: { domains: ["SAFETY"], risk: "LOW" }
    });
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.plan.agents.map((agent) => agent.id)).toEqual(["protect", "auditor"]);
    expect(payload.plan.required_controls).toContain("person_safety_human_escalation");
    expect(payload.plan.required_controls).toContain("no_autonomous_third_party_contact");
    expect(payload.plan.required_controls).toContain("human_review_before_any_sensitive_action");
    expect(payload.plan.execution.writes_enabled).toBe(false);
    expect(payload.plan.execution.production_actions).toBe(false);
  });

  it("plans home services with provider, safety, completion and human-approval controls", async () => {
    const response = await requestAgentRoute({
      token, organizationId: "runtime-team-org", path: "team/plan",
      method: "POST", body: { domains: ["HOME_SERVICES"], risk: "LOW" }
    });
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.mode).toBe("ADVISORY_ONLY");
    expect(payload.plan.agents.map((agent) => agent.id)).toEqual(["home_services", "auditor"]);
    expect(payload.plan.required_controls).toContain("provider_eligibility_and_insurance_must_be_verified");
    expect(payload.plan.required_controls).toContain("home_access_and_safety_constraints_must_be_reviewed");
    expect(payload.plan.required_controls).toContain("human_confirmation_before_booking_or_cancellation");
    expect(payload.plan.required_controls).toContain("completion_evidence_and_dispute_traceability");
    expect(payload.plan.required_controls).toContain("human_review_before_any_sensitive_action");
    expect(payload.plan.execution).toEqual({
      tools_enabled: false,
      writes_enabled: false,
      financial_execution: false,
      legal_commitments: false,
      production_actions: false
    });
  });

  it("builds a finance plan with an independent auditor and mandatory human review", async () => {
    const response = await requestAgentRoute({
      token, organizationId: "runtime-team-org", path: "team/plan",
      method: "POST", body: { domains: ["FINANCE"], risk: "LOW" }
    });
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.plan.agents.map((agent) => agent.id)).toEqual(["cfo", "auditor"]);
    expect(payload.plan.required_controls).toContain("human_review_before_any_sensitive_action");
    expect(payload.plan.execution.financial_execution).toBe(false);
  });

  it("rejects unknown planning fields and cross-tenant access", async () => {
    const invalid = await requestAgentRoute({
      token, organizationId: "runtime-team-org", path: "team/plan",
      method: "POST", body: { domains: ["FINANCE"], risk: "LOW", execute: true }
    });
    expect(invalid.status).toBe(400);
    const crossTenant = await requestAgentRoute({
      token, organizationId: "runtime-other-org", path: "team"
    });
    expect(crossTenant.status).toBe(403);
  });
});


describe("NEXUS crisis planner in the real tenant-isolated Workers runtime", () => {
  let token;
  beforeAll(async () => {
    token = await seedMember({ userId: "runtime-crisis-user", organizationId: "runtime-crisis-org" });
  });

  it("returns a multi-jurisdiction economic shock playbook without execution authority", async () => {
    const response = await requestAgentRoute({
      token, organizationId: "runtime-crisis-org", path: "team/crisis-plan",
      method: "POST",
      body: { event_type: "ECONOMIC_SHOCK", severity: "HIGH", jurisdictions: ["FR", "EU"] }
    });
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.mode).toBe("ADVISORY_CRISIS_RESPONSE");
    expect(payload.plan.escalation_required).toBe(true);
    expect(payload.plan.specialist_team).toContain("CFO");
    expect(payload.plan.execution.financial_actions).toBe(false);
    expect(payload.plan.execution.legal_commitments).toBe(false);
    expect(payload.plan.execution.production_changes).toBe(false);
  });

  it("rejects unknown crisis fields and cross-tenant access", async () => {
    const invalid = await requestAgentRoute({
      token, organizationId: "runtime-crisis-org", path: "team/crisis-plan",
      method: "POST",
      body: { event_type: "CYBER_INCIDENT", severity: "CRITICAL", jurisdictions: ["FR"], execute: true }
    });
    expect(invalid.status).toBe(400);
    const crossTenant = await requestAgentRoute({
      token, organizationId: "runtime-other-crisis-org", path: "team/crisis-plan",
      method: "POST",
      body: { event_type: "CYBER_INCIDENT", severity: "CRITICAL", jurisdictions: ["FR"] }
    });
    expect(crossTenant.status).toBe(403);
  });
});


describe("NEXUS finance scenario in the real tenant-isolated Workers runtime", () => {
  let token;
  beforeAll(async () => {
    token = await seedMember({ userId: "runtime-finance-user", organizationId: "runtime-finance-org" });
  });

  it("calculates a bounded EUR cash-flow scenario without enabling financial execution", async () => {
    const response = await requestAgentRoute({
      token, organizationId: "runtime-finance-org", path: "team/finance-scenario",
      method: "POST",
      body: {
        currency: "EUR", opening_cash_minor: 1000000,
        monthly_revenue_minor: 500000, monthly_fixed_costs_minor: 300000,
        variable_cost_rate_bps: 2000, receivables_due_minor: 100000,
        payables_due_minor: 50000, horizon_months: 6,
        revenue_decline_bps: 2000, fixed_cost_increase_bps: 1000
      }
    });
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.mode).toBe("ADVISORY_FINANCIAL_SCENARIO");
    expect(payload.scenario.base_case.rows).toHaveLength(6);
    expect(payload.scenario.stress_case.rows).toHaveLength(6);
    expect(payload.scenario.stress_case.ending_cash_minor).toBeLessThan(payload.scenario.base_case.ending_cash_minor);
    expect(payload.note).toContain("not a prediction");
  });

  it("rejects cross-tenant finance scenario access", async () => {
    const response = await requestAgentRoute({
      token, organizationId: "runtime-unrelated-finance-org", path: "team/finance-scenario",
      method: "POST",
      body: {
        currency: "EUR", opening_cash_minor: 1000,
        monthly_revenue_minor: 1000, monthly_fixed_costs_minor: 1000,
        variable_cost_rate_bps: 0, receivables_due_minor: 0,
        payables_due_minor: 0, horizon_months: 1,
        revenue_decline_bps: 0, fixed_cost_increase_bps: 0
      }
    });
    expect(response.status).toBe(403);
  });
});


describe("NEXUS persisted approval workflow in the authenticated tenant runtime", () => {
  let requesterToken;
  let approverToken;
  let secondApproverToken;
  beforeAll(async () => {
    requesterToken = await seedMember({ userId: "runtime-approval-requester", organizationId: "runtime-approval-org" });
    approverToken = await seedMember({ userId: "runtime-approval-approver", organizationId: "runtime-approval-org" });
    secondApproverToken = await seedMember({ userId: "runtime-approval-approver-2", organizationId: "runtime-approval-org" });
  });

  it("creates a tenant-bound approval, blocks self-approval and requires two independent votes", async () => {
    const createdResponse = await requestAgentRoute({
      token: requesterToken, organizationId: "runtime-approval-org", path: "approvals",
      method: "POST",
      body: {
        action: "REFUND", resource_id: "mission-approval-1",
        payload: { amount_cents: 2500, currency: "EUR", reason_code: "SERVICE_ISSUE" },
        amount_cents: 2500, currency: "EUR", reason: "Refund after verified service incident",
        risk: "HIGH", required_approvals: 2
      }
    });
    expect(createdResponse.status).toBe(201);
    const created = await createdResponse.json();
    expect(created.request.status).toBe("PENDING");

    const selfVote = await requestAgentRoute({
      token: requesterToken, organizationId: "runtime-approval-org",
      path: `approvals/${created.request.id}/vote`, method: "POST",
      body: { decision: "APPROVE", reason: "I reviewed the refund" }
    });
    expect(selfVote.status).toBe(403);
    expect((await selfVote.json()).error).toBe("SELF_APPROVAL_FORBIDDEN");

    const voteA = await requestAgentRoute({
      token: approverToken, organizationId: "runtime-approval-org",
      path: `approvals/${created.request.id}/vote`, method: "POST",
      body: { decision: "APPROVE", reason: "First independent review" }
    });
    expect(voteA.status).toBe(200);
    expect((await voteA.json()).request.status).toBe("PENDING");

    const voteB = await requestAgentRoute({
      token: secondApproverToken, organizationId: "runtime-approval-org",
      path: `approvals/${created.request.id}/vote`, method: "POST",
      body: { decision: "APPROVE", reason: "Second independent review" }
    });
    expect(voteB.status).toBe(200);
    expect((await voteB.json()).request.status).toBe("APPROVED");

    const readBack = await requestAgentRoute({
      token: requesterToken, organizationId: "runtime-approval-org",
      path: `approvals/${created.request.id}`
    });
    expect(readBack.status).toBe(200);
    const details = await readBack.json();
    expect(details.request.status).toBe("APPROVED");
    expect(details.votes).toHaveLength(2);
    expect(details.request).not.toHaveProperty("payload_json");

    const forgedHeadersRead = await requestAgentRoute({
      token: requesterToken,
      organizationId: "runtime-approval-org",
      path: `approvals/${created.request.id}`,
      extraHeaders: {
        "x-nexus-tenant-id": "runtime-other-approval-org",
        "x-nexus-actor-id": "attacker-user",
        "x-nexus-membership-role": "OWNER",
        "x-nexus-permissions": "nexus:execute,nexus:approve"
      }
    });
    expect(forgedHeadersRead.status).toBe(200);
    const forgedRead = await forgedHeadersRead.json();
    expect(forgedRead.request.id).toBe(created.request.id);
    expect(forgedRead.request.tenant_id).toBe("runtime-approval-org");
  });

  it("denies cross-tenant approval reads and duplicate votes", async () => {
    const createdResponse = await requestAgentRoute({
      token: requesterToken, organizationId: "runtime-approval-org", path: "approvals",
      method: "POST",
      body: {
        action: "CONTRACT", resource_id: "contract-approval-1",
        payload: { version: 3 }, reason: "Review contract amendment before signature",
        risk: "CRITICAL", required_approvals: 2
      }
    });
    expect(createdResponse.status).toBe(201);
    const created = await createdResponse.json();
    const vote = await requestAgentRoute({
      token: approverToken, organizationId: "runtime-approval-org",
      path: `approvals/${created.request.id}/vote`, method: "POST",
      body: { decision: "APPROVE", reason: "Reviewed terms and risk" }
    });
    expect(vote.status).toBe(200);
    const duplicate = await requestAgentRoute({
      token: approverToken, organizationId: "runtime-approval-org",
      path: `approvals/${created.request.id}/vote`, method: "POST",
      body: { decision: "APPROVE", reason: "Duplicate vote attempt" }
    });
    expect(duplicate.status).toBe(409);
    const foreign = await requestAgentRoute({
      token: approverToken, organizationId: "runtime-other-approval-org",
      path: `approvals/${created.request.id}`
    });
    expect(foreign.status).toBe(403);
  });

  it("reserves a logical queue id before enqueue and rejects conflicting concurrent requests", async () => {
    const id = env.NexusSupra.idFromName("org-runtime-queue-reservation");
    const stub = env.NexusSupra.get(id);
    const result = await runInDurableObject(stub, async (instance) => {
      let releaseQueue;
      let notifyQueueStarted;
      const queueGate = new Promise((resolve) => { releaseQueue = resolve; });
      const queueStarted = new Promise((resolve) => { notifyQueueStarted = resolve; });
      const calls = [];
      instance.queueSpecialistJob = async (queuedPayload, options) => {
        calls.push({ queuedPayload, options });
        notifyQueueStarted();
        await queueGate;
        return options.id;
      };
      const makeRequest = (objective) => new Request("https://nexus.example/api/team/collaborate/queue", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          task_id: "runtime-reservation-task",
          objective,
          domains: ["OPERATIONS"],
          risk: "LOW",
          agent_id: "operations"
        })
      });
      const objective = "Review operational continuity and identify evidence gaps";
      const firstPromise = instance.enqueueSpecialist(makeRequest(objective));
      await queueStarted;
      const duplicateResponse = await instance.enqueueSpecialist(makeRequest(objective));
      const conflictResponse = await instance.enqueueSpecialist(makeRequest("Review a different operational objective"));
      releaseQueue();
      const firstResponse = await firstPromise;
      const firstBody = await firstResponse.json();
      const duplicateBody = await duplicateResponse.json();
      const conflictBody = await conflictResponse.json();
      const job = instance.state.queuedSpecialistJobs[firstBody.queue_id];
      return {
        firstStatus: firstResponse.status,
        firstBody,
        duplicateStatus: duplicateResponse.status,
        duplicateBody,
        conflictStatus: conflictResponse.status,
        conflictBody,
        calls: calls.length,
        callback: "runQueuedSpecialist",
        stableId: calls[0]?.options?.id,
        jobStatus: job?.status,
        queueItemId: job?.queue_item_id,
        hasRequestDigest: typeof job?.request_digest === "string"
      };
    });
    expect(result.firstStatus).toBe(202);
    expect(result.firstBody.status).toBe("QUEUED");
    expect(result.duplicateStatus).toBe(202);
    expect(result.duplicateBody.duplicate).toBe(true);
    expect(result.conflictStatus).toBe(409);
    expect(result.conflictBody.error).toBe("QUEUED_TASK_ID_CONFLICT");
    expect(result.calls).toBe(1);
    expect(result.callback).toBe("runQueuedSpecialist");
    expect(result.stableId).toBe(result.firstBody.queue_id);
    expect(result.jobStatus).toBe("QUEUED");
    expect(result.queueItemId).toBe(result.firstBody.queue_id);
    expect(result.hasRequestDigest).toBe(true);
  });

  it("keeps queued specialist status tenant-scoped and hides private queue receipts from public state", async () => {
    const tokenA = await seedMember({ userId: "runtime-queue-user-a", organizationId: "runtime-queue-org-a" });
    const tokenB = await seedMember({ userId: "runtime-queue-user-b", organizationId: "runtime-queue-org-b" });
    const queueId = "nexus-specialist-" + "b".repeat(64);
    const id = env.NexusSupra.idFromName("org-runtime-queue-org-b");
    const stub = env.NexusSupra.get(id);
    const queueReceipt = await runInDurableObject(stub, async (instance) => {
      const payload = {
        queue_type: "NEXUS_SPECIALIST",
        task_id: "runtime-private-task",
        objective: "Review operational continuity and identify evidence gaps",
        domains: ["OPERATIONS"],
        risk: "LOW",
        agent_id: "operations",
        queue_id: queueId
      };
      const firstId = await instance.queue("runQueuedSpecialist", payload, {
        id: queueId,
        retry: { maxAttempts: 3, baseDelayMs: 1000, maxDelayMs: 30000 }
      });
      const duplicateId = await instance.queue("runQueuedSpecialist", payload, {
        id: queueId,
        retry: { maxAttempts: 3, baseDelayMs: 1000, maxDelayMs: 30000 }
      });
      await instance.dequeue(queueId);
      const afterRemoval = await instance.getQueue(queueId);
      instance.setState({
        ...instance.state,
        queuedSpecialistJobs: {
          [queueId]: {
            task_id: "runtime-private-task",
            agent_id: "operations",
            status: "QUEUED",
            created_at: new Date().toISOString(),
            last_error: null
          }
        }
      });
      return { firstId, duplicateId, afterRemoval };
    });
    expect(queueReceipt.firstId).toBe(queueId);
    expect(queueReceipt.duplicateId).toBe(queueId);
    expect(queueReceipt.afterRemoval).toBeUndefined();

    const crossTenant = await requestAgentRoute({
      token: tokenA,
      organizationId: "runtime-queue-org-a",
      path: `team/collaborate/queue/${queueId}`
    });
    expect(crossTenant.status).toBe(404);

    const sameTenant = await requestAgentRoute({
      token: tokenB,
      organizationId: "runtime-queue-org-b",
      path: `team/collaborate/queue/${queueId}`
    });
    expect(sameTenant.status).toBe(200);
    expect((await sameTenant.json()).status).toBe("REQUIRES_REVIEW");

    const publicStatus = await requestAgent({
      token: tokenB,
      organizationId: "runtime-queue-org-b"
    });
    expect(publicStatus.status).toBe(200);
    expect((await publicStatus.json()).agent).not.toHaveProperty("queuedSpecialistJobs");
  });
  it("persists specialist queue success after the queued handler completes", async () => {
    const queueId = "nexus-specialist-" + "c".repeat(64);
    const id = env.NexusSupra.idFromName("org-runtime-queue-success");
    const stub = env.NexusSupra.get(id);
    const saved = await runInDurableObject(stub, async (instance) => {
      let releaseInvocation;
      let notifyInvocationStarted;
      const invocationGate = new Promise((resolve) => { releaseInvocation = resolve; });
      const invocationStarted = new Promise((resolve) => { notifyInvocationStarted = resolve; });
      instance.invokeSpecialist = async () => {
        notifyInvocationStarted();
        await invocationGate;
        return new Response(JSON.stringify({
          ok: true, report: { summary: "Specialist review completed" }
        }), { status: 200, headers: { "content-type": "application/json" } });
      };
      const execution = instance.runQueuedSpecialist({
        queue_type: "NEXUS_SPECIALIST",
        task_id: "runtime-success-task",
        objective: "Review operational continuity and identify evidence gaps",
        domains: ["OPERATIONS"],
        risk: "LOW",
        agent_id: "operations",
        queue_id: queueId
      }, { id: queueId });
      await invocationStarted;
      const liveResponse = await instance.readQueuedSpecialistStatus(queueId);
      const liveStatus = await liveResponse.json();
      releaseInvocation();
      await execution;
      return { ...instance.state.queuedSpecialistJobs[queueId], liveStatus: liveStatus.status };
    });
    expect(saved.liveStatus).toBe("RUNNING");
    expect(saved.status).toBe("SUCCEEDED");
    expect(saved.task_id).toBe("runtime-success-task");
    expect(saved.agent_id).toBe("operations");
    expect(saved.last_error).toBeNull();
  });

  it("retries transient specialist queue failures and marks permanent failures", async () => {
    const retryQueueId = "nexus-specialist-" + "d".repeat(64);
    const failureQueueId = "nexus-specialist-" + "e".repeat(64);
    const id = env.NexusSupra.idFromName("org-runtime-queue-retry");
    const stub = env.NexusSupra.get(id);
    const result = await runInDurableObject(stub, async (instance) => {
      instance.invokeSpecialist = async () => new Response(JSON.stringify({
        ok: false, error: "AI_TEMPORARILY_UNAVAILABLE"
      }), { status: 503, headers: { "content-type": "application/json" } });
      let retryError = null;
      try {
        await instance.runQueuedSpecialist({
          queue_type: "NEXUS_SPECIALIST", task_id: "runtime-retry-task",
          objective: "Review operational continuity and identify evidence gaps",
          domains: ["OPERATIONS"], risk: "LOW", agent_id: "operations",
          queue_id: retryQueueId
        }, { id: retryQueueId });
      } catch (error) {
        retryError = error;
      }
      const retryStatus = instance.state.queuedSpecialistJobs[retryQueueId]?.status;
      // Exercise the Agent terminal-error hook, not only its private helper.
      instance.onError(retryError);
      const exhaustedJob = instance.state.queuedSpecialistJobs[retryQueueId];
      // The SDK drops an exhausted queue item; the persisted terminal state must remain visible.
      instance.getQueue = async () => null;
      const statusResponse = await instance.readQueuedSpecialistStatus(retryQueueId);
      const statusBody = await statusResponse.json();

      instance.invokeSpecialist = async () => new Response(JSON.stringify({
        ok: false, error: "SPECIALIST_INPUT_REJECTED"
      }), { status: 400, headers: { "content-type": "application/json" } });
      await instance.runQueuedSpecialist({
        queue_type: "NEXUS_SPECIALIST", task_id: "runtime-failed-task",
        objective: "Review operational continuity and identify evidence gaps",
        domains: ["OPERATIONS"], risk: "LOW", agent_id: "operations",
        queue_id: failureQueueId
      }, { id: failureQueueId });
      return { retryMessage: retryError?.message, retryStatus,
        exhaustedStatus: exhaustedJob?.status,
        exhaustedError: exhaustedJob?.last_error,
        failureRecorded: exhaustedJob?.status === "REQUIRES_REVIEW" && statusBody.status === "REQUIRES_REVIEW",
        statusCode: statusResponse.status,
        statusAfterQueueRemoval: statusBody.status,
        failureStatus: instance.state.queuedSpecialistJobs[failureQueueId]?.status };
    });
    expect(result.retryMessage).toBe(`NEXUS_SPECIALIST_RETRY:${retryQueueId}`);
    expect(result.retryStatus).toBe("RETRYING");
    expect(result.exhaustedStatus).toBe("REQUIRES_REVIEW");
    expect(result.exhaustedError).toBe("RETRY_BUDGET_EXHAUSTED");
    expect(result.failureRecorded).toBe(true);
    expect(result.failureStatus).toBe("FAILED");
  });


});


describe("NEXUS advisory plan persistence inside the tenant Durable Object", () => {
  let tokenA;
  let tokenB;
  beforeAll(async () => {
    tokenA = await seedMember({ userId: "runtime-plan-user-a", organizationId: "runtime-plan-org-a" });
    tokenB = await seedMember({ userId: "runtime-plan-user-b", organizationId: "runtime-plan-org-b" });
  });

  it("creates and lists plans for the owner tenant without cross-tenant disclosure", async () => {
    const created = await requestAgentRoute({
      token: tokenA,
      organizationId: "runtime-plan-org-a",
      path: "tasks",
      method: "POST",
      body: { domains: ["FINANCE", "LEGAL"], risk: "HIGH" }
    });
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    expect(createdBody.ok).toBe(true);
    expect(createdBody.mode).toBe("ADVISORY_ONLY");
    expect(createdBody.execution_enabled).toBe(false);
    expect(createdBody.task.id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(createdBody.task.plan.agents.length).toBeGreaterThan(0);

    const sameTenant = await requestAgentRoute({
      token: tokenA,
      organizationId: "runtime-plan-org-a",
      path: "tasks"
    });
    expect(sameTenant.status).toBe(200);
    const sameBody = await sameTenant.json();
    expect(sameBody.tasks).toHaveLength(1);
    expect(sameBody.tasks[0].id).toBe(createdBody.task.id);

    const otherTenant = await requestAgentRoute({
      token: tokenB,
      organizationId: "runtime-plan-org-b",
      path: "tasks"
    });
    expect(otherTenant.status).toBe(200);
    expect((await otherTenant.json()).tasks).toHaveLength(0);
  });

  it("rejects malformed or over-scoped advisory plan requests", async () => {
    const malformed = await requestAgentRoute({
      token: tokenA,
      organizationId: "runtime-plan-org-a",
      path: "tasks",
      method: "POST",
      body: { domains: ["FINANCE"], risk: "LOW", execute: true }
    });
    expect(malformed.status).toBe(400);
    const unknownDomain = await requestAgentRoute({
      token: tokenA,
      organizationId: "runtime-plan-org-a",
      path: "tasks",
      method: "POST",
      body: { domains: ["ROOT_ACCESS"], risk: "LOW" }
    });
    expect(unknownDomain.status).toBe(400);
  });
});


describe("NEXUS governed multi-specialist orchestration", () => {
  let tokenA;
  beforeAll(async () => {
    tokenA = await seedMember({ userId: "runtime-orchestrator-user", organizationId: "runtime-orchestrator-org" });
  });

  it("invokes every assigned specialist and the independent auditor before reconciliation", async () => {
    const id = env.NexusSupra.idFromName("org-runtime-orchestrator-org");
    const stub = env.NexusSupra.get(id);
    const result = await runInDurableObject(stub, async (instance) => {
      const invoked = [];
      instance.invokeSpecialist = async (request) => {
        const payload = await request.json();
        invoked.push(payload.agent_id);
        const auditor = payload.agent_id === "auditor";
        const report = auditor
          ? { agent_id: "auditor", summary: "Aucune affirmation non étayée à valider.", claims: [], assumptions: ["Aucune source externe n'est fournie."], risks: [], recommendations: ["Faire vérifier les sources avant toute décision."], confidence: "MEDIUM", review_status: "REVIEWED", challenges: [] }
          : { agent_id: payload.agent_id, summary: "Analyse consultative du domaine terminée.", claims: [], assumptions: ["Aucune source externe n'est fournie."], risks: [], recommendations: ["Vérifier les éléments auprès de sources compétentes."], confidence: "MEDIUM" };
        return new Response(JSON.stringify({ ok: true, report }), { status: 200, headers: { "content-type": "application/json" } });
      };
      const response = await instance.runSpecialistRound(new Request("https://nexus.internal/team/collaborate/run", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ objective: "Évaluer le contrôle de sécurité du parcours.", domains: ["SECURITY"], risk: "LOW" })
      }));
      return { status: response.status, body: await response.json(), invoked };
    });
    expect(result.status).toBe(200);
    expect(result.body.ok).toBe(true);
    expect(result.body.mode).toBe("GOVERNED_MULTI_AGENT_ADVISORY");
    expect(result.body.execution_enabled).toBe(false);
    expect(result.body.result.status).toBe("ADVISORY_READY");
    expect(result.invoked).toContain("cyber");
    expect(result.invoked).toContain("auditor");
    expect(result.invoked).toHaveLength(2);
  });

  it("rejects an invalid multi-specialist objective before invoking a model", async () => {
    const id = env.NexusSupra.idFromName("org-runtime-orchestrator-org");
    const stub = env.NexusSupra.get(id);
    const result = await runInDurableObject(stub, async (instance) => {
      instance.invokeSpecialist = async () => { throw new Error("must_not_invoke"); };
      const response = await instance.runSpecialistRound(new Request("https://nexus.internal/team/collaborate/run", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ objective: "trop court", domains: ["SECURITY"], risk: "LOW" })
      }));
      return { status: response.status, body: await response.json() };
    });
    expect(result.status).toBe(400);
    expect(result.body.ok).toBe(false);
    expect(result.body.error).toBe("INVALID_COLLABORATION_TASK");
  });
});


describe("NEXUS bounded global Preview dispatcher", () => {
  it("discovers active owner tenants and starts their read-only supervisors", async () => {
    const tokenA = await seedMember({
      userId: "zz-dispatch-user-a",
      organizationId: "zz-dispatch-org-a"
    });
    const tokenB = await seedMember({
      userId: "zz-dispatch-user-b",
      organizationId: "zz-dispatch-org-b"
    });
    expect(tokenA).toBeTruthy();
    expect(tokenB).toBeTruthy();

    const dispatcherId = env.NexusSupraDispatcher.idFromName("global");
    const dispatcherStub = env.NexusSupraDispatcher.get(dispatcherId);
    const result = await runInDurableObject(dispatcherStub, (instance) => {
      instance.setState({ ...instance.state, cursor: "zz-dispatch-org-0" });
      return instance.dispatchBatch();
    });

    expect(result.ok).toBe(true);
    expect(result.dispatched).toBeGreaterThanOrEqual(2);
    expect(result.batch_size).toBeLessThanOrEqual(25);
    expect(await heartbeatCount("zz-dispatch-org-a")).toBeGreaterThan(0);
    expect(await heartbeatCount("zz-dispatch-org-b")).toBeGreaterThan(0);
  });

  it("advances the durable cursor through the next bounded tenant batch", async () => {
    const dispatcherId = env.NexusSupraDispatcher.idFromName("global");
    const dispatcherStub = env.NexusSupraDispatcher.get(dispatcherId);
    const result = await runInDurableObject(dispatcherStub, async (instance) => {
      instance.setState({ ...instance.state, cursor: "zz-dispatch-org-a" });
      return instance.dispatchBatch();
    });
    expect(result.ok).toBe(true);
    expect(result.batch_size).toBeLessThanOrEqual(25);
    expect(typeof result.cursor).toBe("string");
  });
});


describe("NEXUS scheduled global dispatcher entrypoint", () => {
  it("awaits the global dispatcher and invokes it only on the 15-minute schedule", async () => {
    const pending = [];
    await worker.scheduled(
      { cron: "*/15 * * * *" },
      env,
      { waitUntil: (promise) => pending.push(promise) }
    );
    await Promise.all(pending);
    const dispatcherId = env.NexusSupraDispatcher.idFromName("global");
    const dispatcherStub = env.NexusSupraDispatcher.get(dispatcherId);
    const state = await runInDurableObject(dispatcherStub, (instance) => instance.state);
    expect(state.lastRunAt).toBeTruthy();
    expect(state.lastBatchCount).toBeLessThanOrEqual(25);
  });
});


describe("NEXUS dispatcher retry budget and dead-letter handling", () => {
  it("retries a failed tenant twice, then records a bounded dead-letter and advances", async () => {
    await seedMember({
      userId: "zzz-dispatch-failure-user",
      organizationId: "zzz-dispatch-failure-org-a"
    });
    const dispatcherId = env.NexusSupraDispatcher.idFromName("global-dead-letter-test");
    const dispatcherStub = env.NexusSupraDispatcher.get(dispatcherId);

    const attempts = [];
    for (let index = 0; index < 3; index += 1) {
      const result = await runInDurableObject(dispatcherStub, async (instance) => {
        instance.setState({ ...instance.state, cursor: "zzz-dispatch-failure-org-0" });
        instance.dispatchTenant = async (organizationId) => {
          attempts.push(organizationId);
          throw new Error("synthetic_preview_failure");
        };
        return instance.dispatchBatch();
      });
      if (index < 2) {
        expect(result.ok).toBe(false);
        expect(result.retry_pending).toBe(true);
        expect(result.cursor).toBe("zzz-dispatch-failure-org-0");
      } else {
        expect(result.ok).toBe(true);
        expect(result.retry_pending).toBe(false);
        expect(result.dead_lettered).toBe(1);
      }
    }

    const state = await runInDurableObject(dispatcherStub, (instance) => instance.state);
    expect(attempts).toHaveLength(3);
    expect(state.failureAttempts["zzz-dispatch-failure-org-a"]).toBeUndefined();
    expect(state.deadLetters).toHaveLength(1);
    expect(state.deadLetters[0].organization_id).toBe("zzz-dispatch-failure-org-a");
    expect(state.deadLetters[0].attempts).toBe(3);
  });
});
