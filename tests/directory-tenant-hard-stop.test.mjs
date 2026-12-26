import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

for (const path of ["/api/clients", "/api/intervenants"]) {
  test(path + " is not held by the legacy tenant hard-stop map", () => {
    const escaped = path.replaceAll("/", "\\/");
    assert.doesNotMatch(
      source,
      new RegExp("\\['GET " + escaped + "',\\s*'TENANT_SCOPED_[A-Z_]+_NOT_READY'\\]")
    );
  });
}
