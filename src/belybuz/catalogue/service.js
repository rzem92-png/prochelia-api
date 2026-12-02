const STATUSES = new Set(["spec", "prototype", "available", "retired"]);
const VISIBILITIES = new Set(["public", "internal"]);
const MAX_TOOLS = 500;
const MAX_TEXT = 240;
const MAX_TAGS = 20;

function plainRecord(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  try {
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  } catch {
    return false;
  }
}

function readRecord(value) {
  if (!plainRecord(value)) return null;
  try {
    const output = Object.create(null);
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== "string") return null;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !Object.hasOwn(descriptor, "value") || !descriptor.enumerable) return null;
      output[key] = descriptor.value;
    }
    return output;
  } catch {
    return null;
  }
}

function safeText(value, max = MAX_TEXT) {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max &&
    !/[\u0000-\u001f\u007f]/.test(value);
}

function safeEvidence(value) {
  return Array.isArray(value) && value.length > 0 && value.length <= 12 &&
    value.every(item => safeText(item, 120));
}

function safeTags(value) {
  if (!Array.isArray(value) || value.length > MAX_TAGS) return [];
  return value.filter(item => safeText(item, 40)).slice(0, MAX_TAGS);
}

function safeTool(value) {
  const tool = readRecord(value);
  if (!tool) return null;
  if (!safeText(tool.id, 64) || !/^[A-Z0-9][A-Z0-9-]{1,63}$/.test(tool.id) ||
      !safeText(tool.name, 100) || !safeText(tool.category, 48) ||
      !STATUSES.has(tool.status) || !VISIBILITIES.has(tool.visibility)) return null;
  if (tool.status === "available" && !safeEvidence(tool.availability_evidence)) return null;
  return tool;
}

export function normalizeCatalogueQuery(value) {
  if (typeof value !== "string" || value.length > 160) return "";
  try { return value.normalize("NFKC").trim().toLocaleLowerCase("en-US"); }
  catch { return ""; }
}

export function validateCatalogue(manifest) {
  const root = readRecord(manifest);
  const errors = [];
  if (!root || !Array.isArray(root.tools) || root.tools.length > MAX_TOOLS) {
    return { ok: false, errors: ["catalogue shape invalid"] };
  }
  const seen = new Set();
  for (let index = 0; index < root.tools.length; index++) {
    const tool = readRecord(root.tools[index]);
    if (!tool) { errors.push(`tool ${index} shape invalid`); continue; }
    if (!safeText(tool.id, 64) || !/^[A-Z0-9][A-Z0-9-]{1,63}$/.test(tool.id)) errors.push(`tool ${index} id invalid`);
    else if (seen.has(tool.id)) errors.push(`duplicate id: ${tool.id}`);
    else seen.add(tool.id);
    if (!safeText(tool.name, 100)) errors.push(`tool ${index} name invalid`);
    if (!safeText(tool.category, 48)) errors.push(`tool ${index} category invalid`);
    if (!STATUSES.has(tool.status)) errors.push(`tool ${index} status invalid`);
    if (!VISIBILITIES.has(tool.visibility)) errors.push(`tool ${index} visibility invalid`);
    if (tool.status === "available" && !safeEvidence(tool.availability_evidence)) errors.push(`tool ${index} requires valid evidence`);
  }
  return { ok: errors.length === 0, errors };
}

function publicCard(tool) {
  const card = { id: tool.id, name: tool.name, category: tool.category };
  const tags = safeTags(tool.tags);
  if (tags.length) card.tags = tags;
  if (safeText(tool.summary, 180)) card.summary = tool.summary;
  if (safeText(tool.access, 32)) card.access = tool.access;
  if (safeText(tool.version, 32)) card.version = tool.version;
  return card;
}

export function listPublicTools(manifest, options = {}) {
  const root = readRecord(manifest);
  if (!root || !Array.isArray(root.tools) || root.tools.length > MAX_TOOLS) return [];
  const opts = readRecord(options) || Object.create(null);
  const query = normalizeCatalogueQuery(opts.query || "");
  const category = safeText(opts.category, 48) ? opts.category : null;
  const output = [];
  const seen = new Set();
  for (const candidate of root.tools) {
    const tool = safeTool(candidate);
    if (!tool || tool.status !== "available" || tool.visibility !== "public" || seen.has(tool.id)) continue;
    seen.add(tool.id);
    if (category && tool.category !== category) continue;
    const haystack = normalizeCatalogueQuery([tool.name, tool.category, ...(safeTags(tool.tags))].join(" "));
    if (query && !haystack.includes(query)) continue;
    output.push(publicCard(tool));
  }
  return output;
}

export function getPublicTool(manifest, id) {
  if (!safeText(id, 64)) return null;
  return listPublicTools(manifest).find(tool => tool.id === id) || null;
}
