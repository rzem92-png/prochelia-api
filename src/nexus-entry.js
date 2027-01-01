import { getAgentByName, routeAgentRequest } from "agents";
import api, { authorizeNexusSupra, resolveNexusSupraTenant } from "./index.js";
export { NexusSupraAgent } from "./belybuz/nexus-supra-agent.js";
export { NexusSupraDispatcher } from "./belybuz/nexus-supra-dispatcher.js";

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
    const url = new URL(request.url);
    if (url.pathname === "/agents/nexus-supra") {
      return json({ ok: false, error: "AGENT_ROUTE_NOT_FOUND" }, 404);
    }
    if (url.pathname.startsWith("/agents/nexus-supra/")) {
      const tenant = await resolveNexusSupraTenant(request, env);
      if (tenant instanceof Response) return tenant;

      const segments = url.pathname.split("/");
      if (segments.length < 4 || segments[1] !== "agents" ||
          segments[2] !== "nexus-supra" || !segments[3]) {
        return json({ ok: false, error: "AGENT_ROUTE_NOT_ALLOWED" }, 403);
      }
      // Durable Object identity is derived only from the authenticated OWNER tenant.
      segments[3] = `org-${tenant.organization_id}`;
      url.pathname = segments.join("/");

      const trustedHeaders = new Headers(request.headers);
      trustedHeaders.set("x-nexus-tenant-id", tenant.organization_id);
      trustedHeaders.set("x-nexus-actor-id", tenant.user_id);
      trustedHeaders.set("x-nexus-membership-role", tenant.role);
      trustedHeaders.set("x-nexus-permissions", tenant.permissions.join(","));
      const tenantRequest = new Request(url, {
        method: request.method,
        headers: trustedHeaders,
        body: ["GET", "HEAD"].includes(request.method) ? undefined : request.body,
        redirect: "manual"
      });

      const authorize = async (currentRequest, route) => {
        if (!["NexusSupra", "NexusSupraAgent"].includes(route?.className)) {
          return json({ ok: false, error: "AGENT_ROUTE_NOT_ALLOWED" }, 403);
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
    if (event?.cron === "*/15 * * * *" && env.NexusSupraDispatcher) {
      const dispatcher = await getAgentByName(env.NexusSupraDispatcher, "global");
      ctx.waitUntil(dispatcher.fetch(new Request("https://nexus.internal/dispatch", { method: "POST" })));
    }
    if (typeof api.scheduled === "function") await api.scheduled(event, env, ctx);
  }
};
