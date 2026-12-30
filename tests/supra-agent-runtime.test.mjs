import test from "node:test";
import assert from "node:assert/strict";
import { getAgentProfile, buildAgentSystemPrompt, validateAgentChatInput, runAgentConversation, validateCollectiveMissionInput, runCollectiveMission } from "../src/supra-agent-runtime.js";

test("all sixteen specialist identities have distinct names and bounded mandates", () => {
  const ids = ["NEXUS_SUPRA","ELENA","LABORATOIRE","QUALITE","CONFORMITE","SECURITE","ARCHITECTURE","FINANCE","ANTI_FRAUDE","EXPERIENCE_CLIENT","ACCESSIBILITE","OBSERVABILITE","DEVELOPPEMENT_COMMERCIAL","JURIDIQUE","RISQUES","CONTINUITE"];
  const profiles = ids.map(getAgentProfile);
  assert.equal(profiles.length, 16);
  assert.equal(new Set(profiles.map(profile => profile.name)).size, 16);
  for (const profile of profiles) {
    assert.ok(profile.title.length > 5);
    assert.ok(profile.expertise.length > 10);
    assert.ok(profile.scope.length > 10);
  }
});

test("agent prompts enforce evidence, permission boundaries and human approval", () => {
  const prompt = buildAgentSystemPrompt("SECURITE");
  assert.match(prompt, /NEXUS SUPRA/);
  assert.match(prompt, /N'invente jamais une action/);
  assert.match(prompt, /approbation explicite de la Gérante/);
  assert.equal(getAgentProfile("UNKNOWN"), null);
});

test("chat input rejects unknown agents, oversized messages and unexpected fields", () => {
  assert.equal(validateAgentChatInput({ agentId: "UNKNOWN", message: "Bonjour" }).ok, false);
  assert.equal(validateAgentChatInput({ agentId: "ELENA", message: "x".repeat(6001) }).error, "INVALID_MESSAGE");
  assert.equal(validateAgentChatInput({ agentId: "ELENA", message: "Bonjour", admin: true }).error, "UNEXPECTED_FIELD");
  assert.equal(validateAgentChatInput({ agentId: "ELENA", message: "Bonjour" }).ok, true);
});

test("conversation is tenant scoped, uses the AI binding and persists both turns", async () => {
  const writes = [];
  const DB = { prepare(sql) { return {
    bind(...values) {
      return {
        all: async () => ({ results: [] }),
        run: async () => { writes.push({ sql, values }); return { success: true }; }
      };
    }
  }; } };
  let call;
  const env = { DB, AI: { run: async (model, payload) => { call = { model, payload }; return { response: "Bonjour, je suis ELENA. Voici mon analyse." }; } } };
  const auth = { user: { id: "manager-1", tenant_id: "tenant-a" } };
  const input = validateAgentChatInput({ agentId: "ELENA", message: "Analyse ce risque." });
  const result = await runAgentConversation(env, input, auth);
  assert.equal(result.agent.name, "ELENA");
  assert.match(result.answer, /analyse/);
  assert.equal(result.executionAllowed, false);
  assert.equal(call.payload.messages[0].role, "system");
  assert.equal(writes.length, 2);
  assert.ok(writes.every(write => write.values[1] === "tenant-a" && write.values[2] === "manager-1"));
});

test("runtime fails closed when AI binding or tenant context is missing", async () => {
  const input = validateAgentChatInput({ agentId: "ELENA", message: "Analyse." });
  await assert.rejects(() => runAgentConversation({ DB: { prepare() {} } }, input, { user: { id: "u", tenant_id: "t" } }), /AI_BINDING_UNAVAILABLE/);
  await assert.rejects(() => runAgentConversation({ DB: { prepare() {} }, AI: { run: async () => ({ response: "ok" }) } }, input, { user: { id: "u" } }), /TENANT_CONTEXT_REQUIRED/);
});

test("collective mission validates a bounded specialist team and adds ADRIAN as coordinator", () => {
  const valid = validateCollectiveMissionInput({ agentIds: ["SECURITE", "QUALITE"], message: "Vérifie la sécurité du parcours." });
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.agentIds, ["SECURITE", "QUALITE", "NEXUS_SUPRA"]);
  assert.equal(validateCollectiveMissionInput({ agentIds: ["NEXUS_SUPRA"], message: "x" }).ok, false);
  assert.equal(validateCollectiveMissionInput({ agentIds: ["SECURITE", "SECURITE"], message: "x" }).error, "INVALID_AGENT_SET");
});

test("collective mission runs each specialist then ADRIAN and never enables external execution", async () => {
  const writes = [];
  const DB = { prepare(sql) { return { bind(...values) { return {
    all: async () => ({ results: [] }),
    run: async () => { writes.push(values); return { success: true }; }
  }; } }; } };
  let calls = 0;
  const env = { DB, AI: { run: async (_model, payload) => {
    calls++;
    return { response: payload.messages[0].content.includes("Directeur exécutif IA") ? "Synthèse ADRIAN." : "Analyse spécialiste." };
  } } };
  const input = validateCollectiveMissionInput({ agentIds: ["SECURITE", "QUALITE"], message: "Audite le parcours." });
  const result = await runCollectiveMission(env, input, { user: { id: "manager", tenant_id: "tenant-a" } });
  assert.equal(calls, 3);
  assert.deepEqual(result.contributions.map(item => item.agent.name), ["NOAH", "THÉO", "ADRIAN"]);
  assert.equal(result.coordinator, "ADRIAN");
  assert.equal(result.executionAllowed, false);
  assert.equal(writes.length, 6);
});
