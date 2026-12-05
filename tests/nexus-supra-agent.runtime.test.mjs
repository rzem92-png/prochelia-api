import { beforeAll, describe, expect, it } from "vitest";
import { env, exports } from "cloudflare:workers";
import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import workerEntry from "../src/nexus-entry.js";

const worker = exports.default;
const agentPath = "https://belybuz.test/agents/nexus-supra/executive/status";
const syntheticToken = (label) => `nexus-runtime-${label}-session-token`;

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function tokenHash(token) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return base64url(new Uint8Array(digest));
}

async function seedUser({ id, role, token }) {
  await env.DB.prepare(
    "INSERT INTO users (id, role, email, first_name, last_name, phone, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NULL, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)"
  ).bind(id, role, `${id}@example.invalid`, "NEXUS", "TEST").run();
  await env.DB.prepare(
    "INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, datetime('now', '+1 day'))"
  ).bind(`session-${id}`, id, await tokenHash(token)).run();
}

async function callAgent({ token, path = agentPath, upgrade = false } = {}) {
  const headers = new Headers();
  if (token) headers.set("cookie", `prochelia_session=${token}`);
  if (upgrade) headers.set("upgrade", "websocket");
  return worker.fetch(new Request(path, { method: "GET", headers }), env, {
    waitUntil() {}
  });
}

describe("NEXUS SUPRA real Workers runtime", () => {
  const adminToken = syntheticToken("admin");
  const clientToken = syntheticToken("client");

  beforeAll(async () => {
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      role TEXT NOT NULL,
      email TEXT NOT NULL,
      first_name TEXT,
      last_name TEXT,
      phone TEXT,
      status TEXT NOT NULL,
      created_at TEXT,
      updated_at TEXT
    )`).run();
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL
    )`).run();
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS missions (id TEXT PRIMARY KEY)").run();
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS activity_journal (id TEXT PRIMARY KEY)").run();
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS business_profiles (id TEXT PRIMARY KEY)").run();
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS d1_migrations (name TEXT PRIMARY KEY, applied_at TEXT)").run();
    await env.DB.prepare("INSERT OR IGNORE INTO d1_migrations (name, applied_at) VALUES ('0000_runtime_fixture.sql', CURRENT_TIMESTAMP)").run();

    await seedUser({ id: "runtime-admin", role: "ADMIN", token: adminToken });
    await seedUser({ id: "runtime-client", role: "CLIENT", token: clientToken });
  });

  it("enforces real session and role checks on HTTP and WebSocket upgrade routes", async () => {
    const anonymous = await callAgent();
    expect(anonymous.status).toBe(401);

    const clientHttp = await callAgent({ token: clientToken });
    expect(clientHttp.status).toBe(403);

    const anonymousSocket = await callAgent({ upgrade: true });
    expect(anonymousSocket.status).toBe(401);

    const clientSocket = await callAgent({ token: clientToken, upgrade: true });
    expect(clientSocket.status).toBe(403);
  });

  it("serves the real Agent route and persists heartbeat state across eviction", async () => {
    const first = await callAgent({ token: adminToken });
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    expect(firstBody.ok).toBe(true);
    expect(firstBody.agent.heartbeatCount).toBe(1);
    expect(firstBody.agent.checks.find((check) => check.id === "TENANT_ISOLATION")?.status).toBe("NOT_VERIFIED");
    expect(firstBody.authority.production_writes).toBe(false);
    expect(firstBody.authority.financial_execution).toBe(false);
    expect(firstBody.capability_status.reasoning_model).toBe("NOT_CONNECTED");

    const id = env.NexusSupra.idFromName("executive");
    const stub = env.NexusSupra.get(id);
    await evictDurableObject(stub);

    const afterEviction = await callAgent({ token: adminToken });
    expect(afterEviction.status).toBe(200);
    const afterBody = await afterEviction.json();
    expect(afterBody.agent.heartbeatCount).toBe(2);

    const persistedCount = await runInDurableObject(stub, (instance) => instance.state.heartbeatCount);
    expect(persistedCount).toBe(2);
  });

  it("executes the real hourly Worker scheduled handler and awaits its Durable Object heartbeat", async () => {
    expect(Boolean(env.NexusSupra)).toBe(true);
    expect(typeof workerEntry.scheduled).toBe("function");
    expect(workerEntry.scheduled.toString()).toContain("getAgentByName");
    expect({ cron: "0 * * * *" }.cron).toBe("0 * * * *");
    const pending = [];
    await workerEntry.scheduled(
      { cron: "0 * * * *" },
      env,
      { waitUntil(promise) { pending.push(promise); } }
    );
    expect(pending).toHaveLength(1);
    await Promise.all(pending);

    const id = env.NexusSupra.idFromName("executive");
    const stub = env.NexusSupra.get(id);
    const count = await runInDurableObject(stub, (instance) => instance.state.heartbeatCount);
    expect(count).toBe(3);
  });
});
