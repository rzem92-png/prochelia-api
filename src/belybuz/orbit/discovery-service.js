/**
 * Deterministic ORBIT discovery prototype.
 * Search only approved catalogue metadata. No AI, network, user-profile reads, or execution.
 * Creator-facing results are restricted to published Available tools.
 * The audience must be derived by a future route from verified server auth; never trust a client flag.
 */
import { validateCatalogue } from "../catalogue/service.js";

const STOP_WORDS = new Set(["the", "and", "for", "with", "need", "want", "tool", "make", "help", "create", "from", "that", "this", "une", "des", "pour", "avec", "les", "qui", "quoi", "mon", "ma"]);
const MIN_SCORE = 2;
const VALID_STATUSES = new Set(["idea", "spec", "prototype", "development", "tests", "security_review", "staging", "available", "iteration", "retired"]);
const ID_PATTERN = /^[A-Z]{2,4}-\d{3}$/;
function tokens(value) {
  return String(value || "").normalize("NFKC").toLocaleLowerCase("en-US")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/[\s-]+/)
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}
function safeStringList(value) {
  return Array.isArray(value) ? value.filter((item) => typeof item === "string").slice(0, 100) : [];
}
function metadata(tool) {
  return [tool.name, tool.category, tool.summary, tool.problem, ...safeStringList(tool.tags), ...safeStringList(tool.persona), ...safeStringList(tool.workflow), ...safeStringList(tool.inputs), ...safeStringList(tool.outputs)]
    .filter((v) => typeof v === "string").join(" ");
}
function validCandidate(tool) {
  return Boolean(tool && typeof tool === "object" && !Array.isArray(tool) &&
    typeof tool.id === "string" && ID_PATTERN.test(tool.id) &&
    typeof tool.name === "string" && tool.name.trim().length >= 2 && tool.name.length <= 120 &&
    typeof tool.category === "string" && tool.category.trim().length >= 2 && tool.category.length <= 80 &&
    VALID_STATUSES.has(tool.status) && ["public", "internal"].includes(tool.visibility));
}
function scoreTool(query, tool) {
  const q = String(query || "").trim().normalize("NFKC").toLocaleLowerCase("en-US");
  const qTokens = tokens(q);
  const name = String(tool.name || "").toLocaleLowerCase("en-US");
  const category = String(tool.category || "").toLocaleLowerCase("en-US");
  const text = metadata(tool).toLocaleLowerCase("en-US");
  const tags = safeStringList(tool.tags);
  const matched = [];
  let score = 0;
  if (q && name.includes(q)) score += 6;
  if (q && category.includes(q)) score += 4;
  for (const token of qTokens) {
    if (name.includes(token)) { score += 4; matched.push(token); }
    else if (tags.some((tag) => tag.toLowerCase().includes(token)) ) { score += 3; matched.push(token); }
    else if (category.includes(token)) { score += 2; matched.push(token); }
    else if (text.includes(token)) { score += 1; matched.push(token); }
  }
  return { score, matched_terms: [...new Set(matched)] };
}
function isCreatorVisible(tool) {
  return validCandidate(tool) && tool.status === "available" && tool.visibility === "public" &&
    Array.isArray(tool.availability_evidence) && tool.availability_evidence.length > 0 &&
    tool.availability_evidence.every((v) => typeof v === "string" && v.trim().length > 0 && v.length <= 500);
}
export function discoverTools(manifest, query, options = {}) {
  const audience = options.audience === "orbit" ? "orbit" : "creator";
  const limit = Number.isInteger(options.limit) ? Math.min(Math.max(options.limit, 1), 10) : 5;
  const normalized = typeof query === "string" ? query.trim().normalize("NFKC").slice(0, 200) : "";
  if (!normalized) return { outcome: "clarification_needed", query: "", matches: [], reason: "EMPTY_QUERY" };
  if (!validateCatalogue(manifest).ok) return { outcome: "catalogue_invalid", query: normalized, matches: [], reason: "INVALID_CATALOGUE" };
  const tools = Array.isArray(manifest?.tools) ? manifest.tools : [];
  const eligible = tools.filter(validCandidate).filter((tool) => tool.status !== "retired")
    .filter((tool) => tool.status !== "available" || (Array.isArray(tool.availability_evidence) && tool.availability_evidence.length > 0 && tool.availability_evidence.every((v) => typeof v === "string" && v.trim().length > 0 && v.length <= 500)))
    .filter((tool) => audience === "orbit" || isCreatorVisible(tool));
  const scored = eligible.map((tool) => ({ tool, ...scoreTool(normalized, tool) }))
    .filter((item) => item.score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score || String(a.tool.id).localeCompare(String(b.tool.id)))
    .slice(0, limit);
  const matches = scored.map(({ tool, score, matched_terms }) => ({
    id: tool.id, name: tool.name, category: tool.category, status: tool.status,
    visibility: audience === "orbit" ? tool.visibility : "public", score, matched_terms,
    result_type: tool.status === "available" && isCreatorVisible(tool) ? "available" : "planned_or_internal"
  }));
  if (matches.some((m) => m.result_type === "available")) return { outcome: "tool_found", query: normalized, matches };
  if (audience === "orbit" && matches.length) return { outcome: "candidate_gap_with_related_specs", query: normalized, matches };
  return { outcome: "candidate_gap", query: normalized, matches: [], reason: "NO_PUBLIC_AVAILABLE_MATCH" };
}
