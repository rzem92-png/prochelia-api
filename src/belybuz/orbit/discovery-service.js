import { validateCatalogue, listPublicTools, listInternalToolSpecs, normalizeCatalogueQuery } from "../catalogue/service.js";

const MAX_LIMIT = 10;

function readOptions(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  try {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return null;
    const output = Object.create(null);
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== "string") return null;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !Object.hasOwn(descriptor, "value") || !descriptor.enumerable) return null;
      output[key] = descriptor.value;
    }
    return output;
  } catch { return null; }
}

export function discoverTools(manifest, query, options = {}) {
  const normalized = normalizeCatalogueQuery(query);
  if (!normalized) return { outcome: "clarification_needed", matches: [] };
  const validation = validateCatalogue(manifest);
  if (!validation.ok) return { outcome: "catalogue_invalid", matches: [] };
  const opts = readOptions(options);
  if (!opts) return { outcome: "catalogue_invalid", matches: [] };
  const audience = opts.audience === "orbit" ? "orbit" : "creator";
  const limit = Number.isInteger(opts.limit) && opts.limit > 0 ? Math.min(opts.limit, MAX_LIMIT) : MAX_LIMIT;
  const publicMatches = listPublicTools(manifest, { query: normalized });
  if (publicMatches.length) return { outcome: "tool_found", matches: publicMatches.slice(0, limit) };
  if (audience !== "orbit") return { outcome: "candidate_gap", matches: [] };
  const matches = listInternalToolSpecs(manifest, normalized);
  return matches.length
    ? { outcome: "candidate_gap_with_related_specs", matches: matches.slice(0, limit) }
    : { outcome: "candidate_gap", matches: [] };
}
