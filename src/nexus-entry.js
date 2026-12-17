import { routeAgentRequest } from "agents";
import { isNexusSupraEnabled } from "./nexus-feature-flag.js";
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
    const url = new URL(request.url);
    // The BFF can legitimately forward the collection root without a trailing slash.
    // Reject it here rather than letting it fall through to the general API router.
    if (url.pathname === "/agents/nexus-supra") {
      return json({ ok: false, error: "AGENT_ROUTE_NOT_FOUND" }, 404);
    }
    if (url.pathname.startsWith("/agents/nexus-supra/")) {
      // Preview deployment remains dark by default. A deliberate config change
      // and reviewed deployment are required before the executive surface opens.
      if (!isNexusSupraEnabled(env)) {
        return json({ ok: false, error: "NEXUS_SUPRA_DISABLED", enabled: false }, 503);
      }
      const tenant = await resolveNexusSupraTenant(request, env);
      if (tenant instanceof Response) return tenant;

      // The URL's agent name is never an authority. Resolve the organization
      // from the authenticated session + active membership, then route to a
      // distinct Durable Object identity for that organization.
      const segments = url.pathname.split("/");
      if (segments.length < 4 || segments[1] !== "agents" ||
          segments[2] !== "nexus-supra" || !segments[3]) {
        return json({ ok: false, error: "AGENT_ROUTE_NOT_ALLOWED" }, 403);
      }
      segments[3] = `org-${tenant.organization_id}`;
      url.pathname = segments.join("/");
      const trustedHeaders = new Headers(request.headers);
      // These values are derived from the authenticated D1 membership, never
      // from caller-supplied headers. Overwrite any spoofed copies.
      trustedHeaders.set("x-nexus-tenant-id", tenant.organization_id);
      trustedHeaders.set("x-nexus-actor-id", tenant.user_id);
      trustedHeaders.set("x-nexus-membership-role", tenant.role);
      trustedHeaders.set("x-nexus-permissions", tenant.permissions.join(","));
      const tenantRequest = new Request(url, { method: request.method, headers: trustedHeaders, body: ["GET", "HEAD"].includes(request.method) ? undefined : request.body, redirect: "manual" });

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
    // Per-tenant Durable Objects run their own durable schedules. Never wake
    // a shared global executive object that could mix tenant state or budgets.
    if (typeof api.scheduled === "function") {
      await api.scheduled(event, env, ctx);
    }
  }
};
