import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

function assertModuleNotMounted(modulePath, exportName) {
  const escaped = modulePath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const importPattern = new RegExp(
    String.raw`(?:from\\s*["'](?:\\./)?${escaped}["']|import\\s*\\(["'](?:\\./)?${escaped}["']\\))`
  );
  assert.equal(importPattern.test(source), false, modulePath + " must not be imported by the production router");
  assert.equal(source.includes(exportName), false, exportName + " must not be invoked by the production router");
}

test("tenant resource helper remains an unmounted foundation until route ownership is reconciled", () => {
  assertModuleNotMounted("tenant-resource-authorization.js", "readTenantResource");
  assert.equal(source.includes("listTenantResources"), false,
    "tenant list helper must not be wired before tenant ownership and route tests pass");
});

test("accounting API remains unmounted until its independent ledger acceptance gates pass", () => {
  assertModuleNotMounted("accounting-api.js", "handleAccountingRoute");
  assert.equal(source.includes("/api/accounting/"), false,
    "accounting endpoints must not become reachable through the production router without an explicit reviewed integration");
});
