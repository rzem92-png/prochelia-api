import { beforeAll, describe, expect, it } from "vitest";
import { env, exports } from "cloudflare:workers";

const worker = exports.default;
const ORIGIN = "https://belybuz.test";

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

async function tokenHash(token) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return base64url(new Uint8Array(digest));
}

async function seedManager({ id, createdAt, token }) {
  await env.DB.prepare(
    "INSERT INTO users (id, role, email, first_name, last_name, password_hash, status, created_at) VALUES (?, 'GERANTE', ?, 'Bootstrap', 'Runtime', 'test-only-password-hash', 'active', ?)"
  ).bind(id, `${id}@example.invalid`, createdAt).run();
  await env.DB.prepare(
    "INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, datetime('now', '+1 day'))"
  ).bind(`session-${id}`, id, await tokenHash(token)).run();
}

async function createOrganization(token, displayName) {
  return worker.fetch(new Request(`${ORIGIN}/api/organizations`, {
    method: "POST",
    headers: {
      cookie: `prochelia_session=${token}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({ display_name: displayName, country_code: "FR" })
  }), env, { waitUntil() {} });
}

describe("organization bootstrap on canonical isolated local D1", () => {
  const initialManagerId = "aaa-bootstrap-initial-manager";
  const laterManagerId = "zzz-bootstrap-later-manager";
  const initialToken = "org-bootstrap-initial-manager-session-token";
  const laterToken = "org-bootstrap-later-manager-session-token";

  beforeAll(async () => {
    await seedManager({
      id: initialManagerId,
      createdAt: "2026-01-01T00:00:00.000Z",
      token: initialToken
    });
    await seedManager({
      id: laterManagerId,
      createdAt: "2026-01-02T00:00:00.000Z",
      token: laterToken
    });
  });

  it("creates two distinct organizations and OWNER memberships atomically for the initial manager", async () => {
    const first = await createOrganization(initialToken, "BELYBUZ Runtime France");
    expect(first.status).toBe(201);
    const firstBody = await first.json();
    expect(firstBody.created).toBe(true);
    expect(firstBody.organization.membership_role).toBe("OWNER");

    const second = await createOrganization(initialToken, "BELYBUZ Runtime Algeria");
    expect(second.status).toBe(201);
    const secondBody = await second.json();
    expect(secondBody.created).toBe(true);
    expect(secondBody.organization.membership_role).toBe("OWNER");

    const firstId = firstBody.organization.id;
    const secondId = secondBody.organization.id;
    expect(firstId).not.toBe(secondId);

    const organizations = await env.DB.prepare(
      "SELECT id, display_name, country_code, created_by_user_id FROM organizations WHERE id IN (?, ?) ORDER BY display_name"
    ).bind(firstId, secondId).all();
    expect(organizations.results).toHaveLength(2);
    expect(organizations.results.map((row) => row.id).sort()).toEqual([firstId, secondId].sort());
    expect(organizations.results.every((row) => row.created_by_user_id === initialManagerId)).toBe(true);

    const memberships = await env.DB.prepare(
      "SELECT organization_id, user_id, role, status FROM organization_memberships WHERE organization_id IN (?, ?) ORDER BY organization_id"
    ).bind(firstId, secondId).all();
    expect(memberships.results).toHaveLength(2);
    expect(memberships.results.every((row) =>
      row.user_id === initialManagerId && row.role === "OWNER" && row.status === "active"
    )).toBe(true);

    const links = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM organization_resource_links WHERE organization_id IN (?, ?)"
    ).bind(firstId, secondId).first("count");
    expect(Number(links || 0)).toBe(0);
  });

  it("rejects a later GERANTE before creating any organization or membership", async () => {
    const before = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM organizations"
    ).first("count");
    const response = await createOrganization(laterToken, "Unauthorized organization");
    expect(response.status).toBe(403);
    expect((await response.json()).error).toBe("INITIAL_MANAGER_REQUIRED");

    const after = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM organizations"
    ).first("count");
    expect(Number(after || 0)).toBe(Number(before || 0));
    const laterMemberships = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM organization_memberships WHERE user_id = ?"
    ).bind(laterManagerId).first("count");
    expect(Number(laterMemberships || 0)).toBe(0);
  });
});
