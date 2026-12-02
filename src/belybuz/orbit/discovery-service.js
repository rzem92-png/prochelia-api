import { validateCatalogue, listPublicTools, normalizeCatalogueQuery } from "../catalogue/service.js";

const MAX_LIMIT = 10;
const safeText = value => typeof value === "string" && value.trim().length > 0 && value.length <= 160;

export function discoverTools(manifest, query, options = {}) {
  const normalized = normalizeCatalogueQuery(query);
  if (!normalized) return { outcome: "clarification_needed", matches: [] };
  const validation = validateCatalogue(manifest);
  if (!validation.ok) return { outcome: "catalogue_invalid", matches: [] };
  const opts = options && typeof options === "object" && !Array.isArray(options) ? options : {};
  const audience = opts.audience === "orbit" ? "orbit" : "creator";
  const limit = Number.isInteger(opts.limit) && opts.limit > 0 ? Math.min(opts.limit, MAX_LIMIT) : MAX_LIMIT;
  const publicMatches = listPublicTools(manifest, { query: normalized });
  if (publicMatches.length) return { outcome: "tool_found", matches: publicMatches.slice(0, limit) };
  if (audience !== "orbit") return { outcome: "candidate_gap", matches: [] };
  const tools = Array.isArray(manifest.tools) ? manifest.tools : [];
  const matches = [];
  for (const tool of tools) {
    if (!tool || typeof tool !== "object" || Array.isArray(tool)) continue;
    if (!safeText(tool.name) || !safeText(tool.category) || !["spec", "prototype"].includes(tool.status) || tool.visibility !== "internal") continue;
    const haystack = normalizeCatalogueQuery([tool.name, tool.category, ...(Array.isArray(tool.tags) ? tool.tags.filter(x => typeof x === "string") : [])].join(" "));
    if (!haystack.includes(normalized)) continue;
    const card = { id: tool.id, name: tool.name, category: tool.category, status: tool.status, visibility: "internal" };
    matches.push(card);
  }
  return matches.length ? { outcome: "candidate_gap_with_related_specs", matches: matches.slice(0, limit) } : { outcome: "candidate_gap", matches: [] };
}
