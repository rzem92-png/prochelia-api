import test from "node:test";
import assert from "node:assert/strict";
import { handleForgeNexusBridge as forgeBridge } from "../src/forge/nexus-bridge.js";
import { canTransitionForgeStatus } from "../src/forge/state-machine.js";

const ORG = "org-preview-1";
const COOKIE = `prochelia_session=${"s".repeat(48)}`;
const ORIGIN = "https://preview.example.test";
const QUEUE_IDS = Object.fromEntries(["engineering", "cyber", "auditor"].map((agent) =>
  [agent, `nexus-specialist-${agent === "engineering" ? "1" : agent === "cyber" ? "2" : "3"}`.padEnd(81, "a").slice(0, 81)]
));

function request(path, { method = "GET", body, cookie = COOKIE, origin = ORIGIN, organization = ORG } = {}) {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  if (origin) headers.set("origin", origin);
  if (organization) headers.set("x-organization-id", organization);
  if (body !== undefined) headers.set("content-type", "application/json");
  return new Request(`https://api.example.test${path}`, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body)
  });
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function makeRuntime() {
  const jobs = new Map();
  const events = [];
  return {
    jobs, events,
    getByName(name) {
      assert.equal(name, `org-${ORG}`);
      return this;
    },
    async createJob(input) {
      assert.equal(input.organization_id, ORG);
      assert.equal(Object.hasOwn(input, "cookie"), false);
      const existing = jobs.get(input.task_id);
      if (existing && existing.objective_hash !== input.objective_hash) {
        return { ok: false, error: "FORGE_IDEMPOTENCY_CONFLICT" };
      }
      if (!existing) jobs.set(input.task_id, {
        ...input, status: "QUEUING", queue_ids: {}, result: null
      });
      const job = jobs.get(input.task_id);
      return { ok: true, duplicate: Boolean(existing), job: structuredClone(job) };
    },
    async recordQueueItem(input) {
      const job = jobs.get(input.task_id);
      if (!job) return { ok: false, error: "FORGE_JOB_NOT_FOUND" };
      const queueIds = { ...job.queue_ids, [input.agent_id]: input.queue_id };
      const nextStatus = ["engineering", "cyber", "auditor"].every((agent) => queueIds[agent]) ? "QUEUED" : "QUEUING";
      if (!canTransitionForgeStatus(job.status, nextStatus)) {
        return { ok: false, error: "FORGE_INVALID_STATUS_TRANSITION" };
      }
      job.queue_ids = queueIds;
      job.status = nextStatus;
      events.push({ event: "queued", agent: input.agent_id });
      return { ok: true, job: structuredClone(job) };
    },
    async getJob(input) {
      const job = jobs.get(input.task_id);
      return job ? { ok: true, job: structuredClone(job) } : { ok: false };
    },
    async getJobForReconciliation(input) {
      const job = jobs.get(input.task_id);
      return job ? { ok: true, job: structuredClone(job) } : { ok: false, error: "FORGE_JOB_NOT_FOUND" };
    },
    async setStatus(input) {
      const job = jobs.get(input.task_id);
      if (!job) return { ok: false };
      if (!canTransitionForgeStatus(job.status, input.status)) {
        return { ok: false, error: "FORGE_INVALID_STATUS_TRANSITION" };
      }
      Object.assign(job, {
        status: input.status,
        result_hash: input.result_hash || null,
        result: input.result || null,
        last_error_code: input.error_code || null
      });
      events.push({ event: "status", status: input.status });
      return { ok: true, job: structuredClone(job) };
    }
  };
}

function makeEnv(fetchNexus, runtime = makeRuntime()) {
  return {
    APP_ENV: "preview",
    CORS_ORIGIN: ORIGIN,
    NEXUS_SUPRA: { fetch: fetchNexus },
    FORGE_RUNTIME: runtime
  };
}

async function authorizeTestOwner(request, organizationId) {
  if (!request.headers.get("cookie")) return { ok:false, status:401, error:"UNAUTHENTICATED" };
  return { ok:true, user_id:"test-owner", organization_id:organizationId, role:"OWNER" };
}

function handleForgeNexusBridge(request, env) {
  return forgeBridge(request, env, authorizeTestOwner);
}

const objective = "Auditer la fiabilité du parcours de développement FORGE et proposer les étapes sûres.";

test("unknown routes are not intercepted", async () => {
  assert.equal(await handleForgeNexusBridge(request("/api/other"), makeEnv(async () => jsonResponse({}))), null);
});

test("bridge requires an authenticated session and an allowed browser origin", async () => {
  const env = makeEnv(async () => jsonResponse({ ok: true }));
  const noCookie = await handleForgeNexusBridge(request("/api/forge/nexus/queue", {
    method: "POST", body: { objective, idempotency_key: "idempotency-key-001" }, cookie: null
  }), env);
  assert.equal(noCookie.status, 401);

  const badOrigin = await handleForgeNexusBridge(request("/api/forge/nexus/queue", {
    method: "POST", body: { objective, idempotency_key: "idempotency-key-001" }, origin: "https://evil.example"
  }), env);
  assert.equal(badOrigin.status, 403);
});

test("bridge rejects secrets, unsupported fields and missing Preview bindings", async () => {
  const env = makeEnv(async () => jsonResponse({ ok: true }));
  const secret = await handleForgeNexusBridge(request("/api/forge/nexus/queue", {
    method: "POST", body: { objective: "Diagnostiquer le worker", idempotency_key: "idempotency-key-001", extra: true }
  }), env);
  assert.equal(secret.status, 400);

  const secretText = await handleForgeNexusBridge(request("/api/forge/nexus/queue", {
    method: "POST", body: { objective: "secret=very-long-sensitive-value-123456", idempotency_key: "idempotency-key-001" }
  }), env);
  assert.equal(secretText.status, 400);

  const noBindings = await handleForgeNexusBridge(request("/api/forge/nexus/queue", {
    method: "POST", body: { objective, idempotency_key: "idempotency-key-001" }
  }), { APP_ENV: "preview", CORS_ORIGIN: ORIGIN });
  assert.equal(noBindings.status, 503);
});

test("bridge denies non-OWNER authorization before touching FORGE runtime or NEXUS", async () => {
  const runtime = makeRuntime();
  let nexusCalls = 0;
  const env = makeEnv(async () => {
    nexusCalls += 1;
    return jsonResponse({ ok:true });
  }, runtime);
  const response = await forgeBridge(request("/api/forge/nexus/queue", {
    method:"POST", body:{ objective, idempotency_key:"unauthorized-owner-001" }
  }), env, async () => ({
    ok:false, status:403, error:"FORGE_OWNER_MEMBERSHIP_REQUIRED"
  }));
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { ok:false, error:"FORGE_OWNER_MEMBERSHIP_REQUIRED" });
  assert.equal(runtime.jobs.size, 0);
  assert.equal(nexusCalls, 0);
});

test("bridge denies a mismatched organization scope before touching runtime or NEXUS", async () => {
  const runtime = makeRuntime();
  let nexusCalls = 0;
  const env = makeEnv(async () => {
    nexusCalls += 1;
    return jsonResponse({ ok:true });
  }, runtime);
  const response = await forgeBridge(request("/api/forge/nexus/queue", {
    method:"POST", body:{ objective, idempotency_key:"organization-scope-mismatch-001" }
  }), env, async () => ({
    ok:true, user_id:"test-owner", organization_id:"another-organization", role:"OWNER"
  }));
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "FORGE_ORGANIZATION_SCOPE_MISMATCH");
  assert.equal(runtime.jobs.size, 0);
  assert.equal(nexusCalls, 0);
});

test("GET denies a non-OWNER before reading a previously stored advisory", async () => {
  const runtime = makeRuntime();
  const taskId = "c".repeat(64);
  runtime.jobs.set(taskId, {
    task_id:taskId, organization_id:ORG, objective,
    objective_hash:"d".repeat(64), domains:["ENGINEERING","SECURITY"], risk:"MEDIUM",
    status:"ADVISORY_READY", queue_ids:{}, result:{summary:"Private advisory"},
    result_hash:"e".repeat(64)
  });
  let nexusCalls = 0;
  const env = makeEnv(async () => {
    nexusCalls += 1;
    return jsonResponse({ ok:true });
  }, runtime);
  const response = await forgeBridge(request(`/api/forge/nexus/jobs/${taskId}`), env, async () => ({
    ok:false, status:403, error:"FORGE_OWNER_MEMBERSHIP_REQUIRED"
  }));
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), {
    ok:false, error:"FORGE_OWNER_MEMBERSHIP_REQUIRED"
  });
  assert.equal(runtime.jobs.size, 1);
  assert.equal(nexusCalls, 0);
});

test("bridge fails closed when the canonical authorization resolver is missing", async () => {
  const response = await forgeBridge(request("/api/forge/nexus/queue", {
    method:"POST", body:{ objective, idempotency_key:"missing-resolver-001" }
  }), makeEnv(async () => jsonResponse({ ok:true })));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "FORGE_AUTHORIZATION_UNAVAILABLE");
});

test("POST delegates primary ENGINEERING and CYBER specialists before the NEXUS audit gate", async () => {
  const runtime = makeRuntime();
  const seen = [];
  const env = makeEnv(async (nexusRequest) => {
    seen.push(nexusRequest);
    assert.equal(nexusRequest.headers.get("cookie"), COOKIE);
    assert.equal(nexusRequest.headers.get("x-organization-id"), ORG);
    assert.equal(nexusRequest.headers.get("origin"), null);
    assert.equal(nexusRequest.method, "POST");
    const body = await nexusRequest.json();
    assert.deepEqual(body.domains, ["ENGINEERING", "SECURITY"]);
    assert.equal(body.risk, "MEDIUM");
    return jsonResponse({
      ok: true, status: "QUEUED",
      queue_id: `nexus-specialist-${body.agent_id === "engineering" ? "1" : body.agent_id === "cyber" ? "2" : "3"}`.padEnd(81, "a").slice(0, 81)
    }, 202);
  }, runtime);

  const response = await handleForgeNexusBridge(request("/api/forge/nexus/queue", {
    method: "POST", body: { objective, idempotency_key: "idempotency-key-001" }
  }), env);
  const body = await response.json();
  assert.equal(response.status, 202);
  assert.equal(body.ok, true);
  assert.equal(body.mode, "NEXUS_GOVERNED_ADVISORY");
  assert.equal(body.execution_enabled, false);
  assert.equal(seen.length, 2);
  assert.deepEqual(seen.map((item) => new URL(item.url).pathname.split("/").at(-1)), ["queue", "queue"]);
  assert.deepEqual(runtime.events.filter((item) => item.event === "queued").map((item) => item.agent),
    ["engineering", "cyber"]);
  const stored = [...runtime.jobs.values()][0];
  assert.equal(stored.organization_id, ORG);
  assert.equal(stored.objective, objective);
  assert.equal(Object.hasOwn(stored, "cookie"), false);
  assert.deepEqual(Object.keys(stored.queue_ids).sort(), ["cyber", "engineering"]);
});

test("GET does not treat an identity-only specialist payload as a completed report", async () => {
  const runtime = makeRuntime();
  const taskId = "f".repeat(64);
  runtime.jobs.set(taskId, {
    task_id: taskId, organization_id: ORG, objective,
    objective_hash: "d".repeat(64), domains: ["ENGINEERING", "SECURITY"], risk: "MEDIUM",
    status: "QUEUED", queue_ids: {
      engineering: QUEUE_IDS.engineering, cyber: QUEUE_IDS.cyber
    }, result: null
  });
  const calls = [];
  const env = makeEnv(async (nexusRequest) => {
    const path = new URL(nexusRequest.url).pathname;
    calls.push(path);
    const agentId = path.includes(QUEUE_IDS.engineering) ? "engineering" : "cyber";
    return jsonResponse({
      ok: true, status: "SUCCEEDED",
      report: { agent_id: agentId }
    });
  }, runtime);

  const response = await handleForgeNexusBridge(request(`/api/forge/nexus/jobs/${taskId}`), env);
  const body = await response.json();
  assert.equal(response.status, 202);
  assert.equal(body.status, "QUEUED");
  assert.equal(body.specialists.every((item) => item.report_available === false), true);
  assert.equal(calls.length, 2);
  assert.equal(runtime.jobs.get(taskId).queue_ids.auditor, undefined);
});

test("GET does not treat another specialist's report as proof for the requested queue", async () => {
  const runtime = makeRuntime();
  const taskId = "e".repeat(64);
  runtime.jobs.set(taskId, {
    task_id: taskId, organization_id: ORG, objective,
    objective_hash: "d".repeat(64), domains: ["ENGINEERING", "SECURITY"], risk: "MEDIUM",
    status: "QUEUED", queue_ids: {
      engineering: QUEUE_IDS.engineering, cyber: QUEUE_IDS.cyber
    }, result: null
  });
  const calls = [];
  const env = makeEnv(async (nexusRequest) => {
    const path = new URL(nexusRequest.url).pathname;
    calls.push(path);
    const isEngineering = path.includes(QUEUE_IDS.engineering);
    return jsonResponse({
      ok: true, status: "SUCCEEDED",
      report: { agent_id: isEngineering ? "cyber" : "cyber", summary: "Wrong queue report" }
    });
  }, runtime);

  const response = await handleForgeNexusBridge(request(`/api/forge/nexus/jobs/${taskId}`), env);
  const body = await response.json();
  assert.equal(response.status, 202);
  assert.equal(body.status, "QUEUED");
  assert.equal(body.specialists.find((item) => item.agent_id === "engineering").report_available, false);
  assert.equal(body.specialists.find((item) => item.agent_id === "cyber").report_available, true);
  assert.equal(calls.length, 2);
  assert.equal(runtime.jobs.get(taskId).queue_ids.auditor, undefined);
});

test("GET queues NEXUS AUDITOR only after both primary specialist reports are complete", async () => {
  const runtime = makeRuntime();
  const taskId = "c".repeat(64);
  runtime.jobs.set(taskId, {
    task_id: taskId, organization_id: ORG, objective,
    objective_hash: "d".repeat(64), domains: ["ENGINEERING", "SECURITY"], risk: "MEDIUM",
    status: "QUEUED", queue_ids: {
      engineering: QUEUE_IDS.engineering, cyber: QUEUE_IDS.cyber
    }, result: null
  });
  const calls = [];
  const env = makeEnv(async (nexusRequest) => {
    const path = new URL(nexusRequest.url).pathname;
    calls.push({ path, method: nexusRequest.method });
    if (path.endsWith("/team/collaborate/queue")) {
      const body = await nexusRequest.json();
      assert.equal(body.agent_id, "auditor");
      return jsonResponse({ ok: true, status: "QUEUED", queue_id: QUEUE_IDS.auditor }, 202);
    }
    return jsonResponse({
      ok: true, status: "SUCCEEDED",
      report: { agent_id: path.includes(QUEUE_IDS.engineering) ? "engineering" : "cyber", summary: "Rapport primaire" }
    });
  }, runtime);

  const response = await handleForgeNexusBridge(request(`/api/forge/nexus/jobs/${taskId}`), env);
  const body = await response.json();
  assert.equal(response.status, 202);
  assert.equal(body.status, "QUEUED");
  assert.deepEqual(body.specialists.map((item) => item.agent_id), ["engineering", "cyber", "auditor"]);
  assert.equal(body.specialists[2].status, "QUEUED");
  assert.equal(calls.length, 3);
  assert.equal(calls[0].method, "GET");
  assert.equal(calls[1].method, "GET");
  assert.equal(calls[2].method, "POST");
  assert.equal(runtime.jobs.get(taskId).queue_ids.auditor, QUEUE_IDS.auditor);
});

test("GET reconciles completed specialist reports through NEXUS and persists a bounded advisory result", async () => {
  const runtime = makeRuntime();
  const taskId = "a".repeat(64);
  const job = {
    task_id: taskId, organization_id: ORG, objective,
    objective_hash: "b".repeat(64), domains: ["ENGINEERING", "SECURITY"], risk: "MEDIUM",
    status: "QUEUED", queue_ids: {
      engineering: QUEUE_IDS.engineering, cyber: QUEUE_IDS.cyber, auditor: QUEUE_IDS.auditor
    }, result: null
  };
  runtime.jobs.set(taskId, job);
  const calls = [];
  const env = makeEnv(async (nexusRequest) => {
    const path = new URL(nexusRequest.url).pathname;
    calls.push(path);
    if (path.endsWith("/team/collaborate")) {
      return jsonResponse({ ok: true, result: { status: "ADVISORY_READY", summary: "Analyse coordonnée et contre-audit terminés." } });
    }
    const agentId = path.includes(QUEUE_IDS.engineering) ? "engineering" :
      path.includes(QUEUE_IDS.cyber) ? "cyber" : "auditor";
    return jsonResponse({
      ok: true, status: "SUCCEEDED",
      report: { agent_id: agentId, summary: "Rapport consultatif" }
    });
  }, runtime);

  const response = await handleForgeNexusBridge(request(`/api/forge/nexus/jobs/${taskId}`), env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.status, "ADVISORY_READY");
  assert.equal(body.execution_enabled, false);
  assert.equal(body.result.summary, "Analyse coordonnée et contre-audit terminés.");
  assert.equal(calls.length, 4);
  assert.equal(runtime.events.at(-1).status, "ADVISORY_READY");
  assert.match(runtime.jobs.get(taskId).result_hash, /^[a-f0-9]{64}$/);
});

test("method mismatches fail closed", async () => {
  const env = makeEnv(async () => jsonResponse({ ok: true }));
  const response = await handleForgeNexusBridge(request("/api/forge/nexus/jobs/" + "a".repeat(64), { method: "POST" }), env);
  assert.equal(response.status, 405);
});

test("production requests outside Forge routes continue through the API handler", async () => {
  const env = makeEnv(async () => jsonResponse({ ok: true }));
  env.APP_ENV = "production";
  assert.equal(await handleForgeNexusBridge(request("/api/health"), env), null);
});

test("NEXUS bridge is unavailable outside Preview, before auth or service calls", async () => {
  let called = false;
  const env = makeEnv(async () => { called = true; return jsonResponse({ ok: true }); });
  env.APP_ENV = "production";
  const response = await handleForgeNexusBridge(
    request("/api/forge/nexus/queue", { method: "POST", body: { objective, idempotency_key: "idempotency-key-prod-01" } }),
    env
  );
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { ok: false, error: "PREVIEW_ONLY" });
  assert.equal(called, false);
});


test("transient first specialist enqueue failure remains retryable with the same idempotency key", async () => {
  const runtime = makeRuntime();
  let calls = 0;
  const env = makeEnv(async (nexusRequest) => {
    calls += 1;
    if (calls === 1) return jsonResponse({ ok: false, error: "temporarily unavailable" }, 503);
    const body = await nexusRequest.json();
    return jsonResponse({
      ok: true, status: "QUEUED",
      queue_id: `nexus-specialist-${body.agent_id === "engineering" ? "1" : "2"}`.padEnd(81, "a").slice(0, 81)
    }, 202);
  }, runtime);
  const payload = { objective, idempotency_key: "retryable-first-enqueue-001" };
  const first = await handleForgeNexusBridge(request("/api/forge/nexus/queue", {
    method: "POST", body: payload
  }), env);
  assert.equal(first.status, 503);
  const firstBody = await first.json();
  assert.equal(firstBody.retryable, true);
  const storedAfterFailure = [...runtime.jobs.values()][0];
  assert.equal(storedAfterFailure.status, "QUEUING");
  assert.deepEqual(storedAfterFailure.queue_ids, {});

  const retry = await handleForgeNexusBridge(request("/api/forge/nexus/queue", {
    method: "POST", body: payload
  }), env);
  const retryBody = await retry.json();
  assert.equal(retry.status, 202);
  assert.equal(retryBody.ok, true);
  // Primary specialists are queued; the independent AUDITOR gate has not run yet.
  assert.equal(retryBody.status, "QUEUING");
  assert.deepEqual(Object.keys([...runtime.jobs.values()][0].queue_ids).sort(), ["cyber", "engineering"]);
  assert.equal(calls, 3);
});


test("partial specialist queue ledger failure retries only the missing specialist idempotently", async () => {
  const runtime = makeRuntime();
  const originalRecord = runtime.recordQueueItem.bind(runtime);
  let failCyberLedgerOnce = true;
  runtime.recordQueueItem = async (input) => {
    if (input.agent_id === "cyber" && failCyberLedgerOnce) {
      failCyberLedgerOnce = false;
      return { ok: false, error: "FORGE_RUNTIME_WRITE_FAILED" };
    }
    return originalRecord(input);
  };
  const enqueueCounts = { engineering: 0, cyber: 0 };
  const queueIds = {
    engineering: QUEUE_IDS.engineering,
    cyber: QUEUE_IDS.cyber
  };
  const env = makeEnv(async (nexusRequest) => {
    const body = await nexusRequest.json();
    enqueueCounts[body.agent_id] += 1;
    return jsonResponse({
      ok: true, status: "QUEUED",
      queue_id: queueIds[body.agent_id],
      duplicate: enqueueCounts[body.agent_id] > 1
    }, 202);
  }, runtime);
  const payload = { objective, idempotency_key: "partial-ledger-retry-001" };

  const first = await handleForgeNexusBridge(request("/api/forge/nexus/queue", {
    method: "POST", body: payload
  }), env);
  assert.equal(first.status, 503);
  assert.equal((await first.json()).error, "FORGE_QUEUE_LEDGER_WRITE_FAILED");
  const task = [...runtime.jobs.values()][0];
  assert.equal(task.status, "PARTIAL");
  assert.deepEqual(Object.keys(task.queue_ids), ["engineering"]);

  const retry = await handleForgeNexusBridge(request("/api/forge/nexus/queue", {
    method: "POST", body: payload
  }), env);
  const retryBody = await retry.json();
  assert.equal(retry.status, 202);
  assert.equal(retryBody.ok, true);
  assert.equal(retryBody.status, "QUEUING");
  assert.deepEqual(enqueueCounts, { engineering: 1, cyber: 2 });
  assert.deepEqual(Object.keys([...runtime.jobs.values()][0].queue_ids).sort(), ["cyber", "engineering"]);
});
