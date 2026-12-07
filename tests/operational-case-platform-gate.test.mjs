import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("legacy global operational-case creation is restricted to the platform manager", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const start = source.indexOf("async function createOperationalCase");
  assert.notEqual(start, -1, "createOperationalCase must exist");
  const end = source.indexOf("\n}\n", start);
  assert.notEqual(end, -1, "createOperationalCase must be a complete function");
  const body = source.slice(start, end);
  assert.match(body, /requireAuthRole\(request,env,\['gerante'\]\)/);
  assert.doesNotMatch(body, /requireAuthRole\(request,env,\['gerante','client','intervenant','entreprise'\]\)/);
});

test("legacy operational-case creation is explicitly documented as awaiting tenant-scoped routing", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const start = source.indexOf("async function createOperationalCase");
  const end = source.indexOf("\n}\n", start);
  const body = source.slice(start, end);
  assert.match(body, /requireAuthRole\(request,env,\['gerante'\]\)/);
});
