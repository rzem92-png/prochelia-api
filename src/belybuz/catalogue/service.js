/**
 * BELYBUZ public catalogue prototype.
 * Pure functions only: no route wiring, persistence, auth, or production access.
 * Public visibility is fail-closed: only explicitly "available" tools are returned.
 */
const PUBLIC_STATUS = "available";
const MAX_QUERY_LENGTH = 100;
const VALID_STATUSES = new Set(["idea", "spec", "prototype", "development", "tests", "security_review", "staging", "available", "iteration", "retired"]);
const VALID_VISIBILITY = new Set(["public", "internal"]);
const ID_PATTERN = /^[A-Z]{2,4}-\d{3}$/;
export function normalizeCatalogueQuery(value) {
  if (typeof value !== "string") return "";
  return value.normalize("NFKC").trim().toLocaleLowerCase("en-US").slice(0, MAX_QUERY_LENGTH);
}
function hasValidEvidence(tool) {
  return Array.isArray(tool?.availability_evidence) && tool.availability_evidence.length > 0 &&
    tool.availability_evidence.every((item) => typeof item === "string" && item.trim().length > 0 && item.length <= 500);
}
function isPublicTool(tool) {
  return Boolean(tool && tool.status === PUBLIC_STATUS && tool.visibility === "public" &&
    typeof tool.id === "string" && ID_PATTERN.test(tool.id) &&
    typeof tool.name === "string" && tool.name.trim().length >= 2 && tool.name.length <= 120 &&
    typeof tool.category === "string" && tool.category.trim().length >= 2 && tool.category.length <= 80 &&
    hasValidEvidence(tool));
}
function publicCard(tool) {
  const card = {};
  if (typeof tool.id === "string" && ID_PATTERN.test(tool.id)) card.id = tool.id;
  if (typeof tool.name === "string" && tool.name.trim().length >= 2 && tool.name.length <= 120) card.name = tool.name;
  if (typeof tool.category === "string" && tool.category.trim().length >= 2 && tool.category.length <= 80) card.category = tool.category;
  if (typeof tool.summary === "string" && tool.summary.length <= 1000) card.summary = tool.summary;
  if (typeof tool.version === "string" && /^\d+\.\d+\.\d+$/.test(tool.version)) card.version = tool.version;
  if (typeof tool.access === "string" && tool.access.length <= 80) card.access = tool.access;
  if (Array.isArray(tool.tags)) card.tags = tool.tags.filter((tag) => typeof tag === "string" && tag.trim().length > 0 && tag.length <= 60).slice(0, 30);
  return card;
}
export function listPublicTools(manifest, options = {}) {
  if (!validateCatalogue(manifest).ok) return [];
  const tools = Array.isArray(manifest?.tools) ? manifest.tools : [];
  const query = normalizeCatalogueQuery(options.query);
  const category = typeof options.category === "string" ? options.category.trim().slice(0, 80) : "";
  const limit = Number.isInteger(options.limit) ? Math.min(Math.max(options.limit, 1), 50) : 20;
  const eligible = tools.filter(isPublicTool).filter((tool) => {
    if (category && tool.category !== category) return false;
    if (!query) return true;
    const card = publicCard(tool);
    const haystack = [card.id, card.name, card.category, card.summary, ...(card.tags || [])]
      .filter(Boolean).join(" ").normalize("NFKC").toLocaleLowerCase("en-US");
    return haystack.includes(query);
  });
  return eligible.slice(0, limit).map(publicCard);
}
export function getPublicTool(manifest, id) {
  if (!validateCatalogue(manifest).ok || typeof id !== "string" || !id.trim()) return null;
  const tool = (Array.isArray(manifest?.tools) ? manifest.tools : []).find((candidate) => candidate.id === id);
  return isPublicTool(tool) ? publicCard(tool) : null;
}
export function validateCatalogue(manifest) {
  const errors = [];
  if (!manifest || !Array.isArray(manifest.tools)) return { ok: false, errors: ["tools must be an array"] };
  const ids = new Set();
  for (const [index, tool] of manifest.tools.entries()) {
    if (!tool || typeof tool !== "object" || Array.isArray(tool)) { errors.push(`tools[${index}] must be an object`); continue; }
    if (typeof tool.id !== "string" || !ID_PATTERN.test(tool.id)) errors.push(`tools[${index}].id invalid`);
    if (typeof tool.id === "string" && ids.has(tool.id)) errors.push(`duplicate id: ${tool.id}`);
    if (typeof tool.id === "string") ids.add(tool.id);
    if (typeof tool.name !== "string" || tool.name.trim().length < 2 || tool.name.length > 120) errors.push(`tools[${index}].name invalid`);
    if (typeof tool.category !== "string" || tool.category.trim().length < 2 || tool.category.length > 80) errors.push(`tools[${index}].category invalid`);
    if (!VALID_STATUSES.has(tool.status)) errors.push(`tools[${index}].status invalid`);
    if (!VALID_VISIBILITY.has(tool.visibility)) errors.push(`tools[${index}].visibility invalid`);
    if (tool.status === "available" && !hasValidEvidence(tool)) errors.push(`available tool ${tool.id} requires valid evidence`);
  }
  return { ok: errors.length === 0, errors };
}
