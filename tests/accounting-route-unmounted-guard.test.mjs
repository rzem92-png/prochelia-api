import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("candidate accounting API remains unmounted from the production Worker router", async () => {
  const router = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.doesNotMatch(router, /accounting-api\.js|handleAccountingRoute/);
});
