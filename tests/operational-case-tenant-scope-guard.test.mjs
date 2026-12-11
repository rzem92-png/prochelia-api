import test from "node:test";
import assert from "node:assert/strict";
import { canCreateOperationalCase } from "../src/index.js";

test("all roles fail closed until operational cases and referenced resources are tenant-scoped", () => {
  for (const role of ["gerante", "GERANTE", "client", "intervenant", "entreprise", "admin", "OWNER", "MANAGER", "FINANCE", "SUPPORT", "", null, undefined]) {
    assert.equal(canCreateOperationalCase(role), false, String(role));
  }
});
