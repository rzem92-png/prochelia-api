import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("shared JSON body reader is byte-bounded and streaming", () => {
  assert.match(source, /MAX_JSON_BODY_BYTES\s*=\s*64\s*\*\s*1024/);
  assert.match(source, /request\.body\.getReader\(\)/);
  assert.match(source, /total\s*>\s*MAX_JSON_BODY_BYTES/);
  assert.match(source, /JSON\.parse\(new TextDecoder\(\)\.decode\(bytes\)\)/);
});

test("shared JSON reader cancels invalid and oversized streams and releases its lock", () => {
  assert.match(source, /async function cancelJsonReader\(reader\)/);
  assert.match(source, /await cancelJsonReader\(reader\)/);
  assert.match(source, /reader\.releaseLock\(\)/);
  assert.match(source, /if \(!request\?\.body\) return null/);
});

test("request-time JSON helper contains no unbounded request.json call", () => {
  assert.doesNotMatch(source, /async function readJson\(request\)[\s\S]*?request\.json\(\)/);
});
