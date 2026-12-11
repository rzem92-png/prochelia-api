import { beforeAll, describe, expect, it } from "vitest";
import { env, exports } from "cloudflare:workers";

const worker = exports.default;
const ORIGIN = "https://belybuz.test";
const SESSION_COOKIE = "prochelia_session";

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

async function tokenHash(token) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return base64url(new Uint8Array(digest));
}

async function seedUser({ id, role, organizationId, membershipRole = role }) {
  const token = `mission-runtime-${id}-session-token`;
  await env.DB.prepare(
    "INSERT INTO users (id, role, email, first_name, last_name, password_hash, status) VALUES (?, ?, ?, 'Runtime', 'Fixture', 'test-only-password-hash', 'active')"
  ).bind(id, role, `${id}@example.invalid`).run();
  await env.DB.prepare(
    "INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, datetime('now', '+1 day'))"
  ).bind(`session-${id}`, id, await tokenHash(token)).run();
  await env.DB.prepare(
    "INSERT INTO organization_memberships (id, organization_id, user_id, role, status) VALUES (?, ?, ?, ?, 'active')"
  ).bind(`membership-${id}-${organizationId}`, organizationId, id, membershipRole).run();
  return token;
}

async function apiRequest(path, { token, organizationId, method = "GET", body }) {
  const headers = {
    cookie: `${SESSION_COOKIE}=${token}`,
    "x-belybuz-organization-id": organizationId
  };
  if (body !== undefined) headers["content-type"] = "application/json";
  return worker.fetch(new Request(`${ORIGIN}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  }), env, { waitUntil() {} });
}

async function seedMission({ suffix, organizationId, clientId, providerId, linkedByUserId }) {
  await env.DB.prepare(
    "INSERT INTO clients (id, user_id) VALUES (?, ?)"
  ).bind(clientId, clientId).run();
  await env.DB.prepare(
    "INSERT INTO intervenants (id, user_id) VALUES (?, ?)"
  ).bind(providerId, providerId).run();
  await env.DB.prepare(
    "INSERT INTO prestations (id, name, active) VALUES (?, 'Prestation runtime', 1)"
  ).bind(`prestation-${suffix}`).run();
  await env.DB.prepare(
    "INSERT INTO missions (id, status, start_at, end_at, prestation_id, client_id, intervenant_id) VALUES (?, 'accepted', '2026-12-12T10:00:00Z', '2026-12-12T11:00:00Z', ?, ?, ?)"
  ).bind(`mission-${suffix}`, `prestation-${suffix}`, clientId, providerId).run();
  for (const [type, id] of [
    ["mission", `mission-${suffix}`],
    ["client", clientId],
    ["intervenant", providerId]
  ]) {
    await env.DB.prepare(
      "INSERT INTO organization_resource_links (id, organization_id, resource_type, resource_id, status, linked_by_user_id) VALUES (?, ?, ?, ?, 'active', ?)"
    ).bind(`link-${suffix}-${type}`, organizationId, type, id, linkedByUserId).run();
  }
}

describe("mission list and detail tenant isolation on the real local D1 runtime", () => {
  let tokens;

  beforeAll(async () => {
    // Real canonical migrations are applied by the Vitest setup file before fixtures.
    for (const organizationId of ["org-a", "org-b"]) {
      await env.DB.prepare(
        "INSERT INTO users (id, role, email, first_name, last_name, password_hash, status) VALUES (?, 'OWNER', ?, 'Runtime', 'Owner', 'test-only-password-hash', 'active')"
      ).bind(`owner-${organizationId}`, `owner-${organizationId}@example.invalid`).run();
    }

    for (const [id, label] of [["org-a", "Organisation A"], ["org-b", "Organisation B"]]) {
      await env.DB.prepare(
        "INSERT INTO organizations (id, display_name, created_by_user_id, status) VALUES (?, ?, ?, 'active')"
      ).bind(id, label, `owner-${id}`).run();
    }

    tokens = {};
    for (const organizationId of ["org-a", "org-b"]) {
      const ownerId = `owner-${organizationId}`;
      const token = `directory-runtime-${ownerId}-session-token`;
      await env.DB.prepare(
        "INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, datetime('now', '+1 day'))"
      ).bind(`session-${ownerId}`, ownerId, await tokenHash(token)).run();
      await env.DB.prepare(
        "INSERT INTO organization_memberships (id, organization_id, user_id, role, status) VALUES (?, ?, ?, 'OWNER', 'active')"
      ).bind(`membership-${ownerId}`, organizationId, ownerId).run();
      tokens[ownerId] = token;
    }

    for (const [id, role, organizationId] of [
      ["legacy-client", "client", "org-a"],
      ["client-a", "CLIENT", "org-a"],
      ["other-client-a", "CLIENT", "org-a"],
      ["provider-a", "PROVIDER", "org-a"],
      ["other-provider-a", "PROVIDER", "org-a"],
      ["client-b", "CLIENT", "org-b"],
      ["provider-b", "PROVIDER", "org-b"]
    ]) {
      tokens[id] = await seedUser({
        id, role, organizationId,
        membershipRole: role === "client" ? "CLIENT" : role
      });
    }

    await seedMission({
      suffix: "a",
      organizationId: "org-a",
      clientId: "client-a",
      providerId: "provider-a",
      linkedByUserId: "owner-org-a"
    });
    await seedMission({
      suffix: "b",
      organizationId: "org-b",
      clientId: "client-b",
      providerId: "provider-b",
      linkedByUserId: "owner-org-b"
    });

    // A second active client/provider identity in org A must not inherit mission A.
    await env.DB.prepare("INSERT INTO clients (id, user_id) VALUES ('other-client-a', 'other-client-a')").run();
    await env.DB.prepare("INSERT INTO intervenants (id, user_id) VALUES ('other-provider-a', 'other-provider-a')").run();
    await env.DB.prepare(
      "INSERT INTO organization_resource_links (id, organization_id, resource_type, resource_id, status, linked_by_user_id) VALUES ('link-other-client-a', 'org-a', 'client', 'other-client-a', 'active', 'owner-org-a')"
    ).run();
    await env.DB.prepare(
      "INSERT INTO organization_resource_links (id, organization_id, resource_type, resource_id, status, linked_by_user_id) VALUES ('link-other-provider-a', 'org-a', 'intervenant', 'other-provider-a', 'active', 'owner-org-a')"
    ).run();
  });

  it("scopes client and provider directories to the active organization and role permission", async () => {
    const clientsA = await apiRequest("/api/clients", {
      token: tokens["owner-org-a"], organizationId: "org-a"
    });
    expect(clientsA.status).toBe(200);
    const clientIdsA = (await clientsA.json()).items.map((item) => item.id).sort();
    expect(clientIdsA).toEqual(["client-a", "other-client-a"]);

    const providersA = await apiRequest("/api/intervenants", {
      token: tokens["owner-org-a"], organizationId: "org-a"
    });
    expect(providersA.status).toBe(200);
    const providerIdsA = (await providersA.json()).items.map((item) => item.id).sort();
    expect(providerIdsA).toEqual(["other-provider-a", "provider-a"]);

    const clientsB = await apiRequest("/api/clients", {
      token: tokens["owner-org-b"], organizationId: "org-b"
    });
    expect(clientsB.status).toBe(200);
    expect((await clientsB.json()).items.map((item) => item.id)).toEqual(["client-b"]);

    const crossTenant = await apiRequest("/api/clients", {
      token: tokens["owner-org-a"], organizationId: "org-b"
    });
    expect(crossTenant.status).toBe(403);

    const financeToken = await seedUser({
      id: "finance-a",
      role: "FINANCE",
      organizationId: "org-a"
    });
    const financeDenied = await apiRequest("/api/clients", {
      token: financeToken, organizationId: "org-a"
    });
    expect(financeDenied.status).toBe(403);
  });

  it("does not cache mission validation denials or mutate mission records", async () => {
    const before = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM missions"
    ).first();

    const response = await apiRequest("/api/missions/validate", {
      method: "POST",
      body: {
        client_id: "client-a",
        intervenant_id: "provider-a",
        prestation_id: "prestation-a"
      }
    });

    expect(response.status).toBe(403);
    const payload = await response.json();
    expect(payload.error).toBe("AUTHENTICATED_VALIDATION_REQUIRED");
    expect(payload.write_enabled).toBe(false);
    expect(response.headers.get("cache-control")).toBe("no-store");

    const after = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM missions"
    ).first();
    expect(Number(after?.count || 0)).toBe(Number(before?.count || 0));
  });

  it("keeps mission creation disabled for an authenticated organization owner without changing D1", async () => {
    const before = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM missions"
    ).first();

    const response = await apiRequest("/api/missions", {
      token: tokens["owner-org-a"],
      organizationId: "org-a",
      method: "POST",
      body: {
        id: "mission-write-gate-probe",
        client_id: "client-a",
        intervenant_id: "provider-a",
        prestation_id: "prestation-a",
        start_at: "2026-12-13T10:00:00Z",
        end_at: "2026-12-13T11:00:00Z",
        price_client: 100,
        price_intervenant: 80,
        commission: 20
      }
    });

    expect(response.status).toBe(503);
    const payload = await response.json();
    expect(payload.error).toBe("MISSION_API_NOT_ACTIVATED");
    expect(payload.write_enabled).toBe(false);
    expect(response.headers.get("cache-control")).toBe("no-store");

    const after = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM missions"
    ).first();
    expect(Number(after?.count || 0)).toBe(Number(before?.count || 0));

    const probe = await env.DB.prepare(
      "SELECT id FROM missions WHERE id = 'mission-write-gate-probe' LIMIT 1"
    ).first();
    expect(probe).toBeNull();
  });

  it("blocks global operational case creation and approval even for GERANTE until resource ownership is tenant-verified", async () => {
    const managerToken = await seedUser({
      id: "global-manager-case-guard",
      role: "gerante",
      organizationId: "org-a",
      membershipRole: "MANAGER"
    });

    const casesBefore = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM operational_cases"
    ).first();
    const createResponse = await apiRequest("/api/cases", {
      token: managerToken,
      organizationId: "org-a",
      method: "POST",
      body: {
        case_type: "retard_leger",
        impact_level: "LOW",
        client_id: "client-a",
        mission_id: "mission-a",
        description: "synthetic tenant-scope guard probe"
      }
    });
    expect(createResponse.status).toBe(503);
    const createPayload = await createResponse.json();
    expect(createPayload.error).toBe("TENANT_SCOPE_REQUIRED");
    expect(createPayload.write_enabled).toBe(false);
    expect(createResponse.headers.get("cache-control")).toBe("no-store");

    const complaintsBefore = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM complaints"
    ).first();
    const complaintResponse = await apiRequest("/api/complaints", {
      token: managerToken,
      organizationId: "org-a",
      method: "POST",
      body: {
        category: "reclamation_information",
        client_id: "client-a",
        mission_id: "mission-a",
        description: "synthetic complaint tenant-scope guard probe"
      }
    });
    expect(complaintResponse.status).toBe(503);
    const complaintPayload = await complaintResponse.json();
    expect(complaintPayload.error).toBe("TENANT_SCOPE_REQUIRED");
    expect(complaintPayload.write_enabled).toBe(false);
    expect(complaintResponse.headers.get("cache-control")).toBe("no-store");
    const complaintsAfter = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM complaints"
    ).first();
    expect(Number(complaintsAfter?.count || 0)).toBe(Number(complaintsBefore?.count || 0));

    const approveResponse = await apiRequest("/api/cases/approve", {
      token: managerToken,
      organizationId: "org-a",
      method: "POST",
      body: { case_id: "pre-existing-cross-tenant-case-probe" }
    });
    expect(approveResponse.status).toBe(503);
    const approvePayload = await approveResponse.json();
    expect(approvePayload.error).toBe("TENANT_SCOPE_REQUIRED");
    expect(approvePayload.write_enabled).toBe(false);
    expect(approveResponse.headers.get("cache-control")).toBe("no-store");

    const casesAfter = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM operational_cases"
    ).first();
    expect(Number(casesAfter?.count || 0)).toBe(Number(casesBefore?.count || 0));
    const actions = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM case_actions"
    ).first();
    expect(Number(actions?.count || 0)).toBe(0);
  });

  it("keeps operational case and complaint creation closed for organization members until tenant ownership is implemented", async () => {
    const caseResponse = await apiRequest("/api/cases", {
      token: tokens["legacy-client"],
      organizationId: "org-a",
      method: "POST",
      body: { case_type: "test", client_id: "client-a", description: "synthetic" }
    });
    expect(caseResponse.status).toBe(503);
    expect((await caseResponse.json()).error).toBe("TENANT_SCOPE_REQUIRED");

    const complaintResponse = await apiRequest("/api/complaints", {
      token: tokens["legacy-client"],
      organizationId: "org-a",
      method: "POST",
      body: { category: "test", client_id: "client-a", description: "synthetic" }
    });
    expect(complaintResponse.status).toBe(503);
    expect((await complaintResponse.json()).error).toBe("TENANT_SCOPE_REQUIRED");

    const complaintCount = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM complaints WHERE client_id = 'client-a'"
    ).first();
    expect(Number(complaintCount?.count || 0)).toBe(0);
  });

  it("fails closed for every organization-facing finance role until all finance queries are tenant-scoped", async () => {
    for (const [id, role, membershipRole] of [
      ["finance-tenant-guard", "FINANCE", "FINANCE"],
      ["manager-finance-guard", "GERANTE", "MANAGER"],
      ["company-finance-guard", "COMPANY", "MANAGER"],
      ["societe-finance-guard", "SOCIETE", "MANAGER"]
    ]) {
      const token = await seedUser({
        id,
        role,
        organizationId: "org-a",
        membershipRole
      });
      const response = await apiRequest("/api/finance/dashboard", {
        token,
        organizationId: "org-a"
      });
      expect(response.status, role).toBe(503);
      const body = await response.json();
      expect(body.error, role).toBe("FINANCE_TENANT_SCOPE_REQUIRED");
      expect(body.write_enabled, role).toBe(false);
      expect(response.headers.get("cache-control"), role).toBe("no-store");
    }
  });

  it("denies SUPPORT from finance workspace without an explicit finance permission", async () => {
    const supportToken = await seedUser({
      id: "support-finance-guard",
      role: "SUPPORT",
      organizationId: "org-a"
    });
    const storedUser = await env.DB.prepare(
      "SELECT role FROM users WHERE id = 'support-finance-guard'"
    ).first();
    expect(storedUser?.role).toBe("SUPPORT");
    const response = await apiRequest("/api/finance/dashboard", {
      token: supportToken,
      organizationId: "org-a"
    });
    const body = await response.json();
    expect({status:response.status,error:body.error}).toEqual({status:403,error:"FORBIDDEN"});
  });

  it("enforces canonical foreign keys for business records and tenant resource links", async () => {
    await expect(
      env.DB.prepare(
        "INSERT INTO clients (id, user_id) VALUES ('fk-invalid-client', 'missing-user')"
      ).run()
    ).rejects.toThrow();

    await expect(
      env.DB.prepare(
        "INSERT INTO organization_resource_links (id, organization_id, resource_type, resource_id, status, linked_by_user_id) VALUES ('fk-invalid-link', 'org-a', 'client', 'client-a', 'active', 'missing-user')"
      ).run()
    ).rejects.toThrow();
  });

  it("returns only the authenticated client's own mission from the selected tenant", async () => {
    const response = await apiRequest("/api/missions", {
      token: tokens["client-a"], organizationId: "org-a"
    });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.items.map((item) => item.id)).toEqual(["mission-a"]);
    expect(body.read_only).toBe(true);
    expect(body.items[0]).not.toHaveProperty("address");
    expect(body.items[0]).not.toHaveProperty("commission");

    const detail = await apiRequest("/api/missions/mission-a", {
      token: tokens["client-a"], organizationId: "org-a"
    });
    expect(detail.status).toBe(200);
    const detailBody = await detail.json();
    expect(detailBody.read_only).toBe(true);
    expect(detailBody.item.id).toBe("mission-a");
    expect(detailBody.item).not.toHaveProperty("address");
    expect(detailBody.item).not.toHaveProperty("commission");
  });

  it("returns an empty list and the same generic 404 for a different client in the same tenant", async () => {
    const list = await apiRequest("/api/missions", {
      token: tokens["other-client-a"], organizationId: "org-a"
    });
    expect(list.status).toBe(200);
    expect((await list.json()).items).toEqual([]);

    const detail = await apiRequest("/api/missions/mission-a", {
      token: tokens["other-client-a"], organizationId: "org-a"
    });
    expect(detail.status).toBe(404);
    expect((await detail.json()).error).toBe("MISSION_NOT_FOUND");
  });

  it("returns only the assigned provider's mission and denies another provider", async () => {
    const list = await apiRequest("/api/missions", {
      token: tokens["provider-a"], organizationId: "org-a"
    });
    expect(list.status).toBe(200);
    expect((await list.json()).items.map((item) => item.id)).toEqual(["mission-a"]);

    const assignedDetail = await apiRequest("/api/missions/mission-a", {
      token: tokens["provider-a"], organizationId: "org-a"
    });
    expect(assignedDetail.status).toBe(200);
    expect((await assignedDetail.json()).item.id).toBe("mission-a");

    const detail = await apiRequest("/api/missions/mission-a", {
      token: tokens["other-provider-a"], organizationId: "org-a"
    });
    expect(detail.status).toBe(404);
    expect((await detail.json()).error).toBe("MISSION_NOT_FOUND");
  });

  it("keeps the second organization isolated and rejects a cross-tenant selector", async () => {
    const tenantB = await apiRequest("/api/missions", {
      token: tokens["client-b"], organizationId: "org-b"
    });
    expect(tenantB.status).toBe(200);
    expect((await tenantB.json()).items.map((item) => item.id)).toEqual(["mission-b"]);

    const crossTenant = await apiRequest("/api/missions", {
      token: tokens["client-a"], organizationId: "org-b"
    });
    expect(crossTenant.status).toBe(403);
  });


  it("fails closed for revoked client and provider resource links", async () => {
    await env.DB.prepare(
      "UPDATE organization_resource_links SET status = 'revoked' WHERE organization_id = 'org-a' AND resource_type = 'client' AND resource_id = 'client-a'"
    ).run();
    const clientLinkRevoked = await apiRequest("/api/missions/mission-a", {
      token: tokens["client-a"], organizationId: "org-a"
    });
    expect(clientLinkRevoked.status).toBe(404);
    const clientListAfterRevocation = await apiRequest("/api/missions", {
      token: tokens["client-a"], organizationId: "org-a"
    });
    expect((await clientListAfterRevocation.json()).items.map((item) => item.id)).not.toContain("mission-a");
    await env.DB.prepare(
      "UPDATE organization_resource_links SET status = 'active' WHERE organization_id = 'org-a' AND resource_type = 'client' AND resource_id = 'client-a'"
    ).run();

    await env.DB.prepare(
      "UPDATE organization_resource_links SET status = 'revoked' WHERE organization_id = 'org-a' AND resource_type = 'intervenant' AND resource_id = 'provider-a'"
    ).run();
    const providerLinkRevoked = await apiRequest("/api/missions/mission-a", {
      token: tokens["client-a"], organizationId: "org-a"
    });
    expect(providerLinkRevoked.status).toBe(404);
    const providerListAfterRevocation = await apiRequest("/api/missions", {
      token: tokens["provider-a"], organizationId: "org-a"
    });
    expect((await providerListAfterRevocation.json()).items.map((item) => item.id)).not.toContain("mission-a");
    await env.DB.prepare(
      "UPDATE organization_resource_links SET status = 'active' WHERE organization_id = 'org-a' AND resource_type = 'intervenant' AND resource_id = 'provider-a'"
    ).run();
  });

  it("rejects expired sessions and revoked memberships at the real route boundary", async () => {
    await env.DB.prepare(
      "UPDATE sessions SET expires_at = datetime('now', '-1 day') WHERE user_id = 'other-client-a'"
    ).run();
    const expired = await apiRequest("/api/missions", {
      token: tokens["other-client-a"], organizationId: "org-a"
    });
    expect(expired.status).toBe(401);

    await env.DB.prepare(
      "UPDATE organization_memberships SET status = 'revoked' WHERE organization_id = 'org-a' AND user_id = 'provider-a'"
    ).run();
    const revokedMembership = await apiRequest("/api/missions", {
      token: tokens["provider-a"], organizationId: "org-a"
    });
    expect(revokedMembership.status).toBe(403);
  });

  it("denies a valid session with no active organization membership", async () => {
    const token = await seedUser({
      id: "unaffiliated-client",
      role: "CLIENT",
      organizationId: "org-a"
    });
    await env.DB.prepare(
      "DELETE FROM organization_memberships WHERE organization_id = 'org-a' AND user_id = 'unaffiliated-client'"
    ).run();

    const list = await apiRequest("/api/missions", {
      token,
      organizationId: "org-a"
    });
    expect(list.status).toBe(403);

    const detail = await apiRequest("/api/missions/mission-a", {
      token,
      organizationId: "org-a"
    });
    expect(detail.status).toBe(403);
  });

  it("fails closed when the mission organization link is no longer active", async () => {
    await env.DB.prepare(
      "UPDATE organization_resource_links SET status = 'revoked' WHERE organization_id = 'org-a' AND resource_type = 'mission' AND resource_id = 'mission-a'"
    ).run();
    const detail = await apiRequest("/api/missions/mission-a", {
      token: tokens["client-a"], organizationId: "org-a"
    });
    expect(detail.status).toBe(404);
    expect((await detail.json()).error).toBe("MISSION_NOT_FOUND");
  });
});
