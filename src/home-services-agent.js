export const HOSA_AGENT_ID = "HOSA";
export const HOSA_SUPERVISOR_AGENT_ID = "NEXUS_SUPRA";
export const HOSA_READ_CAPABILITIES = Object.freeze(["READ_TENANT_REQUESTS","READ_ASSIGNMENTS","READ_VISITS","READ_DISPUTES"]);
export const HOSA_FORBIDDEN_CAPABILITIES = Object.freeze(["WRITE_D1","CHANGE_PRICING","APPROVE_CREDENTIALS","RESOLVE_DISPUTES","AUTHORIZE_PAYMENT","EXECUTE_PAYOUT"]);

const ACTIONS = Object.freeze({
  REVIEW_SAFETY: "REVIEW_SAFETY",
  QUALIFY_REQUEST: "QUALIFY_REQUEST",
  PREPARE_QUOTE: "PREPARE_QUOTE",
  AWAIT_CLIENT_ACCEPTANCE: "AWAIT_CLIENT_ACCEPTANCE",
  MATCH_ELIGIBLE_PROVIDER: "MATCH_ELIGIBLE_PROVIDER",
  AWAIT_PROVIDER_RESPONSE: "AWAIT_PROVIDER_RESPONSE",
  SCHEDULE_VISIT: "SCHEDULE_VISIT",
  MONITOR_VISIT: "MONITOR_VISIT",
  COLLECT_COMPLETION_EVIDENCE: "COLLECT_COMPLETION_EVIDENCE",
  VERIFY_COMPLETION: "VERIFY_COMPLETION",
  REVIEW_DISPUTE: "REVIEW_DISPUTE"
});

const activeAssignment = (rows, requestId) =>
  rows.filter((row) => row.request_id === requestId && ["PROPOSED", "ACCEPTED"].includes(row.status))
    .sort((a,b) => Number(b.status === "ACCEPTED") - Number(a.status === "ACCEPTED"))[0];
const activeVisit = (rows, requestId) =>
  rows.filter((row) => row.request_id === requestId && !["CANCELLED", "NO_SHOW"].includes(row.status))
    .sort((a,b) => String(b.scheduled_start_at || "").localeCompare(String(a.scheduled_start_at || "")))[0];
const activeDispute = (rows, requestId) =>
  rows.find((row) => row.request_id === requestId && ["OPEN", "INVESTIGATING"].includes(row.status));

function proposal(request, action, reason, priority) {
  return {
    agent_id: HOSA_AGENT_ID,
    supervisor_agent_id: HOSA_SUPERVISOR_AGENT_ID,
    request_id: request.id,
    action,
    reason,
    priority,
    approval_required: true,
    execution_allowed: false
  };
}

/**
 * HOSA is a deterministic home-services workflow coordinator.
 * It only proposes the next safe operational step; it never writes to D1,
 * changes prices, approves credentials, resolves disputes or triggers payments.
 */
export function buildHomeServicesAgentBriefing({
  requests = [],
  assignments = [],
  visits = [],
  disputes = [],
  actorRole = "MANAGER"
} = {}) {
  if (!["OWNER", "ADMIN", "MANAGER"].includes(actorRole)) {
    return {
      ok: false,
      error: "HOSA_MANAGER_SCOPE_REQUIRED",
      agent_id: HOSA_AGENT_ID,
      supervisor_agent_id: HOSA_SUPERVISOR_AGENT_ID,
      execution_allowed: false,
      proposals: []
    };
  }
  if (![requests, assignments, visits, disputes].every(Array.isArray)) {
    return {
      ok: false,
      error: "HOSA_CONTEXT_INVALID",
      agent_id: HOSA_AGENT_ID,
      supervisor_agent_id: HOSA_SUPERVISOR_AGENT_ID,
      execution_allowed: false,
      proposals: []
    };
  }

  const proposals = [];
  for (const request of requests) {
    if (!request || typeof request.id !== "string" || !request.id) continue;
    if (activeDispute(disputes, request.id) || request.status === "DISPUTED") {
      proposals.push(proposal(request, ACTIONS.REVIEW_DISPUTE,
        "Un litige actif exige une revue humaine et une décision traçable.", 100));
      continue;
    }
    if (request.safety_review_status !== "CLEARED") {
      proposals.push(proposal(request, ACTIONS.REVIEW_SAFETY,
        "La revue de sécurité doit être réalisée avant qualification et affectation.", 95));
      continue;
    }
    if (request.status === "SUBMITTED") {
      proposals.push(proposal(request, ACTIONS.QUALIFY_REQUEST,
        "La sécurité est validée ; qualifier le périmètre et les besoins avant le devis.", 90));
      continue;
    }
    if (request.status === "QUALIFYING") {
      proposals.push(proposal(request, ACTIONS.PREPARE_QUOTE,
        "Préparer un devis explicite à partir du périmètre validé.", 80));
      continue;
    }
    if (request.status === "QUOTED") {
      proposals.push(proposal(request, ACTIONS.AWAIT_CLIENT_ACCEPTANCE,
        "Le client doit accepter le devis avant toute affectation.", 75));
      continue;
    }
    if (request.status === "ACCEPTED") {
      const assignment = activeAssignment(assignments, request.id);
      if (!assignment) {
        proposals.push(proposal(request, ACTIONS.MATCH_ELIGIBLE_PROVIDER,
          "Rechercher un intervenant dont les contrôles et créneaux sont valides.", 85));
      } else if (assignment.status === "PROPOSED") {
        proposals.push(proposal(request, ACTIONS.AWAIT_PROVIDER_RESPONSE,
          "Attendre la réponse de l’intervenant proposé.", 65));
      } else {
        const visit = activeVisit(visits, request.id);
        if (!visit) {
          proposals.push(proposal(request, ACTIONS.SCHEDULE_VISIT,
            "L’affectation est acceptée ; planifier la visite sur le créneau réservé.", 70));
        } else if (["SCHEDULED", "PROVIDER_ON_SITE"].includes(visit.status)) {
          proposals.push(proposal(request, ACTIONS.MONITOR_VISIT,
            "Suivre l’arrivée et le déroulement de la visite planifiée.", 60));
        } else if (visit.status === "IN_PROGRESS") {
          proposals.push(proposal(request, ACTIONS.COLLECT_COMPLETION_EVIDENCE,
            "Suivre l’intervention et recueillir les preuves autorisées avec consentement.", 55));
        } else if (visit.status === "COMPLETED") {
          proposals.push(proposal(request, ACTIONS.VERIFY_COMPLETION,
            "Vérifier la clôture opérationnelle et les éventuelles contestations.", 45));
        }
      }
      continue;
    }
    if (request.status === "SCHEDULED") {
      proposals.push(proposal(request, ACTIONS.MONITOR_VISIT,
        "Suivre l’arrivée de l’intervenant et les éventuels retards.", 60));
      continue;
    }
    if (request.status === "IN_PROGRESS") {
      proposals.push(proposal(request, ACTIONS.COLLECT_COMPLETION_EVIDENCE,
        "Suivre la visite et recueillir les preuves autorisées avec consentement.", 55));
      continue;
    }
    if (request.status === "COMPLETED") {
      proposals.push(proposal(request, ACTIONS.VERIFY_COMPLETION,
        "Vérifier la clôture opérationnelle et les éventuelles contestations.", 45));
    }
  }

  proposals.sort((a, b) => b.priority - a.priority || a.request_id.localeCompare(b.request_id));
  return {
    ok: true,
    agent_id: HOSA_AGENT_ID,
    supervisor_agent_id: HOSA_SUPERVISOR_AGENT_ID,
    mode: "PROPOSE_ONLY",
    execution_allowed: false,
    approval_required: true,
    read_capabilities: HOSA_READ_CAPABILITIES,
    forbidden_capabilities: HOSA_FORBIDDEN_CAPABILITIES,
    proposals,
    total: proposals.length,
    actions: ACTIONS
  };
}
