/**
 * BELYBUZ public catalogue prototype.
 * Pure functions only: no route wiring, persistence, auth, or production access.
 * Public visibility is fail-closed: only explicitly "available" tools are returned.
 */

const PUBLIC_STATUS = "available";
const MAX_QUERY_LENGTH = 100;
const PUBLIC_FIELDS = ["id", "name", "category", "summary", "version", "access", "tags"];

export function normalizeCatalogueQuery(value) {
  if (typeof value !== "string") return "";
  return value.normalize("NFKC").trim().toLocaleLowerCase("en-US").slice(0, MAX_QUERY_LENGTH);
}

function isPublicTool(tool) {
  return tool && tool.status === PUBLIC_STATUS && tool.visibility === "public" &&
    typeof tool.id === "string" && typeof tool.name === "string" &&
    Array.isArray(tool.availability_evidence) && tool.availability_evidence.length > 0;
}

function publicCard(tool) {
  const card = {};
  for (const field of PUBLIC_FIELDS) {
    if (tool[field] !== undefined) card[field] = tool[field];
  }
  return card;
}

export function listPublicTools(manifest, options = {}) {
  const tools = Array.isArray(manifest?.tools) ? manifest.tools : [];
  const query = normalizeCatalogueQuery(options.query);
  const category = typeof options.category === "string" ? options.category.trim() : "";
  const limit = Number.isInteger(options.limit) ? Math.min(Math.max(options.limit, 1), 50) : 20;

  const eligible = tools.filter(isPublicTool).filter((tool) => {
    if (category && tool.category !== category) return false;
    if (!query) return true;
    const haystack = [tool.id, tool.name, tool.category, tool.summary, ...(Array.isArray(tool.tags) ? tool.tags : [])]
      .filter(Boolean).join(" ").normalize("NFKC").toLocaleLowerCase("en-US");
    return haystack.includes(query);
  });

  return eligible.slice(0, limit).map(publicCard);
}

export function getPublicTool(manifest, id) {
  if (typeof id !== "string" || !id.trim()) return null;
  const tool = (Array.isArray(manifest?.tools) ? manifest.tools : []).find((candidate) => candidate.id === id);
  return isPublicTool(tool) ? publicCard(tool) : null;
}

export function validateCatalogue(manifest) {
  const errors = [];
  if (!manifest || !Array.isArray(manifest.tools)) return { ok: false, errors: ["tools must be an array"] };
  const ids = new Set();
  for (const [index, tool] of manifest.tools.entries()) {
    if (!tool || typeof tool !== "object") { errors.push(`tools[${index}] must be an object`); continue; }
    if (typeof tool.id !== "string" || !/^[A-Z]{2,4}-\d{3}$/.test(tool.id)) errors.push(`tools[${index}].id invalid`);
    if (ids.has(tool.id)) errors.push(`duplicate id: ${tool.id}`);
    ids.add(tool.id);
    if (typeof tool.name !== "string" || tool.name.trim().length < 2) errors.push(`tools[${index}].name invalid`);
    if (!["idea", "spec", "prototype", "development", "tests", "security_review", "staging", "available", "iteration", "retired"].includes(tool.status)) errors.push(`tools[${index}].status invalid`);
    if (tool.status === "available" && (!tool.availability_evidence || !Array.isArray(tool.availability_evidence) || tool.availability_evidence.length === 0)) errors.push(`available tool ${tool.id} requires evidence`);
    if (tool.status === "available" && !["public", "internal"].includes(tool.visibility)) errors.push(`available tool ${tool.id} requires explicit visibility`);
  }
  return { ok: errors.length === 0, errors };
}
