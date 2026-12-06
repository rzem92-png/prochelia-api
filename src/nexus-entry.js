import { routeAgentRequest } from "agents";
import api, { authorizeNexusSupra, resolveNexusSupraTenant } from "./index.js";
export { NexusSupraAgent } from "./belybuz/nexus-supra-agent.js";

function json(body, status = 404) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}

export default {
  async fetch(request, env, ctx) {
    if (new URL(request.url).pathname.startsWith("/agents/nexus-supra/")) {
      const tenant = await resolveNexusSupraTenant(request, env);
      if (tenant instanceof Response) return tenant;

      // Durable Object identity is scoped to the tenant authorized from the
      // authenticated session and active D1 membership, never to a client-
      // supplied DO name. This prevents cross-organization state and quota sharing.
      const tenantAgentName = `org-${tenant.organization_id}`;
      const tenantUrl = new URL(request.url);
      const pathSegments = tenantUrl.pathname.split("/");
      if (pathSegments[1] !== "agents" || pathSegments[2] !== "nexus-supra" || !pathSegments[3]) {
        return json({ ok: false, error: "AGENT_ROUTE_NOT_ALLOWED" }, 403);
      }
      pathSegments[3] = tenantAgentName;
      tenantUrl.pathname = pathSegments.join("/");
      const tenantRequest = new Request(tenantUrl, request);

      const authorize = async (currentRequest, route) => {
        if (route?.className !== "NexusSupraAgent") {
          return json({ ok: false, error: "AGENT_ROUTE_NOT_ALLOWED" });
        }
        return authorizeNexusSupra(currentRequest, env);
      };

      return (await routeAgentRequest(tenantRequest, env, {
        onBeforeRequest: authorize,
        onBeforeConnect: authorize
      })) || json({ ok: false, error: "AGENT_NOT_FOUND" });
    }
    return api.fetch(request, env, ctx);
  },

  async scheduled(event, env, ctx) {
    // Each tenant Durable Object schedules its own supervision in onStart.
    // Never wake a shared global "executive" object from the Worker Cron.
    if (typeof api.scheduled === "function") {
      await api.scheduled(event, env, ctx);
    }
  }
};
