import { describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";

const OBJECTIVE = "Valider l'isolation et l'idempotence du runtime FORGE.";
const DOMAINS = ["ENGINEERING", "SECURITY"];

async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function runtimeFor(name) {
  const id = env.FORGE_RUNTIME.idFromName(name);
  return env.FORGE_RUNTIME.get(id);
}

async function createJob(runtime, taskId, organizationId) {
  return runtime.createJob({
    task_id: taskId,
    organization_id: organizationId,
    objective: OBJECTIVE,
    objective_hash: await sha256(OBJECTIVE),
    domains: DOMAINS,
    risk: "MEDIUM"
  });
}

describe("FORGE Durable Object — Cloudflare workerd runtime", () => {
  it("persists a job and returns an idempotent replay without duplicate creation", async () => {
    const organizationId = crypto.randomUUID();
    const runtime = runtimeFor(organizationId);
    const taskId = await sha256(crypto.randomUUID());

    const first = await createJob(runtime, taskId, organizationId);
    const replay = await createJob(runtime, taskId, organizationId);

    expect(first.ok).toBe(true);
    expect(first.duplicate).toBe(false);
    expect(replay.ok).toBe(true);
    expect(replay.duplicate).toBe(true);
    expect(replay.job.task_id).toBe(taskId);
    expect(replay.job.status).toBe("QUEUING");
  });

  it("rejects a forged objective digest before persisting anything", async () => {
    const organizationId = crypto.randomUUID();
    const runtime = runtimeFor(organizationId);
    const taskId = await sha256(crypto.randomUUID());

    const rejected = await runtime.createJob({
      task_id: taskId,
      organization_id: organizationId,
      objective: OBJECTIVE,
      objective_hash: "f".repeat(64),
      domains: DOMAINS,
      risk: "MEDIUM"
    });

    expect(rejected).toEqual({ ok: false, error: "FORGE_OBJECTIVE_HASH_MISMATCH" });
    expect(await runtime.getJob({ task_id: taskId, organization_id: organizationId }))
      .toEqual({ ok: false, error: "FORGE_JOB_NOT_FOUND" });
  });

  it("isolates organization-scoped reads inside a Durable Object", async () => {
    const organizationId = crypto.randomUUID();
    const otherOrganizationId = crypto.randomUUID();
    const runtime = runtimeFor(organizationId);
    const taskId = await sha256(crypto.randomUUID());

    expect((await createJob(runtime, taskId, organizationId)).ok).toBe(true);
    expect(await runtime.getJob({ task_id: taskId, organization_id: otherOrganizationId }))
      .toEqual({ ok: false, error: "FORGE_JOB_NOT_FOUND" });
  });

  it("serializes concurrent duplicate submissions to one durable job", async () => {
    const organizationId = crypto.randomUUID();
    const runtime = runtimeFor(organizationId);
    const taskId = await sha256(crypto.randomUUID());

    const results = await Promise.all([
      createJob(runtime, taskId, organizationId),
      createJob(runtime, taskId, organizationId),
      createJob(runtime, taskId, organizationId)
    ]);

    expect(results.every(result => result.ok)).toBe(true);
    expect(results.filter(result => result.duplicate).length).toBe(2);
    expect(results.filter(result => !result.duplicate).length).toBe(1);
  });

  it("enforces specialist queue idempotency and rejects conflicting queue IDs", async () => {
    const organizationId = crypto.randomUUID();
    const runtime = runtimeFor(organizationId);
    const taskId = await sha256(crypto.randomUUID());
    expect((await createJob(runtime, taskId, organizationId)).ok).toBe(true);

    const queueId = `nexus-specialist-${"a".repeat(64)}`;
    const item = { task_id: taskId, organization_id: organizationId, agent_id: "engineering", queue_id: queueId };
    expect((await runtime.recordQueueItem(item)).ok).toBe(true);
    expect((await runtime.recordQueueItem(item)).duplicate).toBe(true);
    expect(await runtime.recordQueueItem({ ...item, queue_id: `nexus-specialist-${"b".repeat(64)}` }))
      .toEqual({ ok: false, error: "FORGE_QUEUE_ID_CONFLICT" });
  });
});
