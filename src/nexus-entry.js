import { getAgentByName, routeAgentRequest } from "agents";
import api, { authorizeNexusSupra } from "./index.js";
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
      const denied = await authorizeNexusSupra(request, env);
      if (denied) return denied;

      const authorize = async (currentRequest, route) => {
        if (route?.className !== "NexusSupraAgent") {
          return json({ ok: false, error: "AGENT_ROUTE_NOT_ALLOWED" });
        }
        return authorizeNexusSupra(currentRequest, env);
      };

      return (await routeAgentRequest(request, env, {
        onBeforeRequest: authorize,
        onBeforeConnect: authorize
      })) || json({ ok: false, error: "AGENT_NOT_FOUND" });
    }
    return api.fetch(request, env, ctx);
  },

  async scheduled(event, env, ctx) {
    if (event?.cron === "0 * * * *" && env?.NexusSupra) {
      ctx.waitUntil((async () => {
        const agent = await getAgentByName(env.NexusSupra, "executive");
        const result = await agent.fetch(
          new Request("https://nexus-supra/agents/nexus-supra/executive/heartbeat")
        );
        if (!result.ok) throw new Error("NEXUS_SUPRA_HEARTBEAT_FAILED");
      })());
    }
    if (typeof api.scheduled === "function") {
      await api.scheduled(event, env, ctx);
    }
  }
};
