import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const config = JSON.parse(await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
const observability = config.observability;

test("Production Worker redacts query strings and disables automatic request invocation logs", () => {
  assert.equal(observability.enabled, true);
  assert.equal(observability.head_sampling_rate, 1);
  assert.equal(observability.redact_query_string, true);
  assert.equal(observability.logs.enabled, true);
  assert.equal(observability.logs.invocation_logs, false);
  assert.equal(observability.logs.head_sampling_rate, 1);
  assert.equal(observability.logs.persist, true);
  assert.equal(observability.traces.enabled, false);
  assert.equal(observability.traces.persist, false);
});

async function collectSourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...await collectSourceFiles(fullPath));
    } else if (/\.(?:js|mjs|cjs|ts|jsx|tsx)$/.test(entry.name)) {
      files.push(fullPath);
    }
  }
  return files;
}

function isCodePosition(source, target) {
  let quote = null;
  let escaped = false;
  let lineComment = false;
  let blockComment = false;
  for (let i = 0; i < target; i++) {
    const char = source[i];
    const next = source[i + 1];
    if (lineComment) { if (char === "\n") lineComment = false; continue; }
    if (blockComment) { if (char === "*" && next === "/") { blockComment = false; i++; } continue; }
    if (quote) { if (escaped) escaped = false; else if (char === "\\") escaped = true; else if (char === quote) quote = null; continue; }
    if (char === "/" && next === "/") { lineComment = true; i++; continue; }
    if (char === "/" && next === "*") { blockComment = true; i++; continue; }
    if (char === "'" || char === "\"" || char === String.fromCharCode(96)) { quote = char; continue; }
  }
  return !quote && !lineComment && !blockComment;
}

function extractConsoleCalls(source) {
  const pattern = /\bconsole\.(?:log|info|warn|debug|error)\s*\(/g;
  const calls = [];
  for (let match; (match = pattern.exec(source));) {
    if (!isCodePosition(source, match.index)) continue;
    const open = pattern.lastIndex - 1;
    let depth = 1;
    let quote = null;
    let escaped = false;
    let lineComment = false;
    let blockComment = false;
    let end = open + 1;
    for (; end < source.length && depth > 0; end++) {
      const char = source[end];
      const next = source[end + 1];
      if (lineComment) {
        if (char === "\n") lineComment = false;
        continue;
      }
      if (blockComment) {
        if (char === "*" && next === "/") {
          blockComment = false;
          end++;
        }
        continue;
      }
      if (quote) {
        if (escaped) {
          escaped = false;
        } else if (char === "\\") {
          escaped = true;
        } else if (char === quote) {
          quote = null;
        }
        continue;
      }
      if (char === "/" && next === "/") {
        lineComment = true;
        end++;
        continue;
      }
      if (char === "/" && next === "*") {
        blockComment = true;
        end++;
        continue;
      }
      if (char === "'" || char === "\"" || char === String.fromCharCode(96)) {
        quote = char;
        continue;
      }
      if (char === "(") depth++;
      if (char === ")") depth--;
    }
    calls.push(source.slice(open + 1, Math.max(open + 1, end - 1)));
  }
  return calls;
}

test("Custom Worker logs across the entire src tree do not include request URLs, identity or credentials", async () => {
  const srcDirectory = fileURLToPath(new URL("../src/", import.meta.url));
  const files = await collectSourceFiles(srcDirectory);
  assert.ok(files.length > 0, "source tree must be scanned");
  const sensitive = /request\.url|authorization|token|secret|email|user_id|client_id|payload|body|cookie|session/i;
  const findings = [];
  for (const file of files) {
    const source = await readFile(file, "utf8");
    for (const call of extractConsoleCalls(source)) {
      if (sensitive.test(call)) findings.push({ file, call });
    }
  }
  assert.deepEqual(findings, [], "sensitive values must not be passed to console log calls");
});
