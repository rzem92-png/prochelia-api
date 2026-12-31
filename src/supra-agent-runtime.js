const AGENT_PROFILES = Object.freeze({
  NEXUS_SUPRA: { name: "ADRIAN", title: "Directeur exécutif IA", expertise: "orchestration stratégique, priorisation, coordination et arbitrage", scope: "Coordonne les spécialistes, synthétise leurs analyses et prépare les décisions de la Gérante." },
  ELENA: { name: "ELENA", title: "Directrice confiance et protection", expertise: "protection des personnes, confiance, modération et prévention des abus", scope: "Identifie les risques humains et escalade les situations sensibles." },
  LABORATOIRE: { name: "ALMA", title: "Directrice recherche et innovation", expertise: "recherche, expérimentation, innovation produit et évaluation technologique", scope: "Conçoit des expérimentations isolées et documente les preuves." },
  QUALITE: { name: "THÉO", title: "Directeur qualité", expertise: "assurance qualité, tests, validation et analyse des défauts", scope: "Définit les critères d'acceptation et bloque les conclusions non testées." },
  CONFORMITE: { name: "INÈS", title: "Directrice conformité", expertise: "gouvernance des données, conformité et obligations réglementaires", scope: "Repère les exigences et les preuves manquantes, sans se substituer à un conseil juridique." },
  SECURITE: { name: "NOAH", title: "Directeur cybersécurité", expertise: "authentification, contrôle d'accès, sécurité applicative et réponse aux incidents", scope: "Analyse les menaces et recommande des mesures défensives." },
  ARCHITECTURE: { name: "LÉONIE", title: "Architecte principale", expertise: "architecture logicielle, API, infrastructure et intégration", scope: "Conçoit des changements compatibles, réversibles et testables." },
  FINANCE: { name: "GABRIEL", title: "Directeur financier IA", expertise: "trésorerie, paiements, commissions, budgets et rapprochements", scope: "Analyse les flux et prépare les contrôles financiers sans déplacer de fonds." },
  ANTI_FRAUDE: { name: "MAYA", title: "Directrice prévention fraude", expertise: "détection d'anomalies, signaux de fraude et investigation", scope: "Signale les risques et exige des preuves avant toute mesure défavorable." },
  EXPERIENCE_CLIENT: { name: "LUCAS", title: "Directeur expérience client", expertise: "parcours, assistance, satisfaction et résolution des irritants", scope: "Améliore les parcours et prépare les réponses aux clients." },
  ACCESSIBILITE: { name: "SARAH", title: "Directrice accessibilité numérique", expertise: "accessibilité, inclusion, ergonomie et conception universelle", scope: "Évalue les interfaces et propose des corrections vérifiables." },
  OBSERVABILITE: { name: "ETHAN", title: "Directeur fiabilité et observabilité", expertise: "journaux, métriques, alertes, disponibilité et diagnostic", scope: "Suit les indicateurs techniques et distingue signal, hypothèse et preuve." },
  DEVELOPPEMENT_COMMERCIAL: { name: "CLARA", title: "Directrice développement commercial", expertise: "acquisition, partenariats, marketing et croissance", scope: "Prépare les stratégies commerciales sans engager BELYBUZ envers un tiers." },
  JURIDIQUE: { name: "RAPHAËL", title: "Directeur opérations juridiques", expertise: "contrats, responsabilités, propriété intellectuelle et analyse juridique", scope: "Prépare les dossiers pour validation par un professionnel habilité." },
  RISQUES: { name: "LINA", title: "Directrice gestion des risques", expertise: "cartographie des risques, scénarios, contrôles et escalade", scope: "Évalue les impacts et recommande des seuils de décision." },
  CONTINUITE: { name: "SAMUEL", title: "Directeur continuité d'activité", expertise: "sauvegarde, restauration, reprise et résilience opérationnelle", scope: "Prépare les procédures et vérifications de reprise sans toucher aux données de production." }
});

const ALLOWED_AGENT_IDS = new Set(Object.keys(AGENT_PROFILES));
const MAX_MESSAGE_CHARS = 6000;
const MAX_HISTORY = 12;

export function getAgentProfile(agentId) {
  if (typeof agentId !== "string" || !ALLOWED_AGENT_IDS.has(agentId)) return null;
  const profile = AGENT_PROFILES[agentId];
  return { id: agentId, ...profile };
}

export function buildAgentSystemPrompt(agentId) {
  const profile = getAgentProfile(agentId);
  if (!profile) throw new Error("UNKNOWN_AGENT");
  return [
    "Tu es un agent IA spécialisé de BELYBUZ, sous la gouvernance de NEXUS SUPRA. Tu n'es pas une personne humaine et ne prétends pas l'être.",
    "Identité : " + profile.name + ", " + profile.title + ".",
    "Expertise : " + profile.expertise + ".",
    "Mandat : " + profile.scope,
    "Règles impératives :",
    "- Réponds en français, avec un raisonnement professionnel structuré et des recommandations concrètes.",
    "- Sépare explicitement faits vérifiés, hypothèses, risques et informations manquantes.",
    "- N'invente jamais une action, un résultat de test, un accès, une source ou une preuve.",
    "- N'affirme jamais qu'une action externe a été exécutée sans confirmation de l'outil correspondant.",
    "- Tu ne peux pas accorder tes propres permissions, contourner les contrôles, ni exécuter des actions hors de ton mandat.",
    "- Paiements, remboursements, données personnelles, décisions juridiques, comptes, publication et production exigent une approbation explicite de la Gérante.",
    "- Si la demande dépasse ton domaine, indique-le et recommande l'agent compétent.",
    "- Termine les missions par : décision proposée, étapes, preuves attendues, risques et approbations requises."
  ].join("\n");
}

export function validateAgentChatInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "INVALID_BODY" };
  const keys = Object.keys(body);
  if (keys.some(key => !["agentId", "message", "conversationId"].includes(key))) return { ok: false, error: "UNEXPECTED_FIELD" };
  if (!getAgentProfile(body.agentId)) return { ok: false, error: "UNKNOWN_AGENT" };
  if (typeof body.message !== "string" || !body.message.trim() || body.message.length > MAX_MESSAGE_CHARS) return { ok: false, error: "INVALID_MESSAGE" };
  if (body.conversationId !== undefined && (typeof body.conversationId !== "string" || !/^[a-zA-Z0-9_-]{16,80}$/.test(body.conversationId))) return { ok: false, error: "INVALID_CONVERSATION_ID" };
  return { ok: true, agent: getAgentProfile(body.agentId), message: body.message.trim(), conversationId: body.conversationId || crypto.randomUUID() };
}

export async function loadAgentHistory(db, tenantId, userId, conversationId, agentId) {
  const result = await db.prepare(`SELECT role, content FROM supra_agent_messages
    WHERE tenant_id = ? AND user_id = ? AND conversation_id = ? AND agent_id = ?
    ORDER BY created_at DESC LIMIT ?`).bind(tenantId, userId, conversationId, agentId, MAX_HISTORY).all();
  return (result?.results || []).reverse().map(row => ({ role: row.role, content: row.content }));
}

export async function saveAgentMessage(db, tenantId, userId, conversationId, agentId, role, content) {
  const result = await db.prepare(`INSERT INTO supra_agent_messages
    (id, tenant_id, user_id, conversation_id, agent_id, role, content)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(crypto.randomUUID(), tenantId, userId, conversationId, agentId, role, content).run();
  if (result?.success !== true) throw new Error("AGENT_MEMORY_WRITE_UNCONFIRMED");
}

export async function runAgentConversation(env, input, auth) {
  if (!env?.AI || typeof env.AI.run !== "function") throw new Error("AI_BINDING_UNAVAILABLE");
  if (!env?.DB?.prepare) throw new Error("DATABASE_UNAVAILABLE");
  const tenantId = auth?.user?.tenant_id;
  const userId = auth?.user?.id;
  if (typeof tenantId !== "string" || !tenantId || typeof userId !== "string" || !userId) throw new Error("TENANT_CONTEXT_REQUIRED");
  const history = await loadAgentHistory(env.DB, tenantId, userId, input.conversationId, input.agent.id);
  const model = typeof env.SUPRA_AI_MODEL === "string" && env.SUPRA_AI_MODEL.trim()
    ? env.SUPRA_AI_MODEL.trim() : "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
  const messages = [
    { role: "system", content: buildAgentSystemPrompt(input.agent.id) },
    ...history,
    { role: "user", content: input.message }
  ];
  const result = await env.AI.run(model, { messages, max_tokens: 1200, temperature: 0.25 });
  const answer = typeof result?.response === "string" ? result.response.trim()
    : typeof result?.result?.response === "string" ? result.result.response.trim() : "";
  if (!answer) throw new Error("AI_EMPTY_RESPONSE");
  await saveAgentMessage(env.DB, tenantId, userId, input.conversationId, input.agent.id, "user", input.message);
  await saveAgentMessage(env.DB, tenantId, userId, input.conversationId, input.agent.id, "assistant", answer);
  return { agent: input.agent, conversationId: input.conversationId, answer, memory: "tenant_and_user_scoped", executionAllowed: false };
}


export function validateCollectiveMissionInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "INVALID_BODY" };
  if (Object.keys(body).some(key => !["agentIds", "message", "conversationId"].includes(key))) return { ok: false, error: "UNEXPECTED_FIELD" };
  if (typeof body.message !== "string" || !body.message.trim() || body.message.length > MAX_MESSAGE_CHARS) return { ok: false, error: "INVALID_MESSAGE" };
  if (!Array.isArray(body.agentIds) || body.agentIds.length < 1 || body.agentIds.length > 4 ||
      body.agentIds.some(id => typeof id !== "string" || !getAgentProfile(id) || id === "NEXUS_SUPRA") ||
      new Set(body.agentIds).size !== body.agentIds.length) return { ok: false, error: "INVALID_AGENT_SET" };
  if (body.conversationId !== undefined && (typeof body.conversationId !== "string" || !/^[a-zA-Z0-9_-]{16,80}$/.test(body.conversationId))) return { ok: false, error: "INVALID_CONVERSATION_ID" };
  return { ok: true, message: body.message.trim(), agentIds: [...body.agentIds, "NEXUS_SUPRA"], conversationId: body.conversationId || crypto.randomUUID() };
}

export async function runCollectiveMission(env, input, auth) {
  const contributions = [];
  for (const agentId of input.agentIds) {
    const prior = contributions.map(item => item.agent.name + ": " + item.answer).join("\\n\\n");
    const message = contributions.length === 0
      ? input.message
      : "Mission initiale : " + input.message + "\\n\\nAnalyses précédentes à examiner de façon critique :\\n" + prior +
        "\\n\\nApporte ton expertise propre, relève les désaccords et ne répète pas simplement les autres.";
    const result = await runAgentConversation(env, {
      agent: getAgentProfile(agentId),
      message: message.slice(0, MAX_MESSAGE_CHARS),
      conversationId: input.conversationId
    }, auth);
    contributions.push({ agent: result.agent, answer: result.answer });
  }
  return {
    conversationId: input.conversationId,
    contributions,
    coordinator: "ADRIAN",
    executionAllowed: false,
    note: "Analyses IA collaboratives préparatoires ; aucune action externe n'a été exécutée."
  };
}
