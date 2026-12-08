import test from "node:test";
import assert from "node:assert/strict";
import { canCreateOperationalCase } from "../src/index.js";

test("only the platform-level GERANTE can create global operational cases", () => {
  assert.equal(canCreateOperationalCase("gerante"), true);
  assert.equal(canCreateOperationalCase("GERANTE"), true);
});

test("organization and participant roles fail closed until tenant-scoped case creation is implemented", () => {
  for (const role of ["client", "intervenant", "entreprise", "admin", "OWNER", "MANAGER", "FINANCE", "SUPPORT", "", null, undefined]) {
    assert.equal(canCreateOperationalCase(role), false, String(role));
  }
});
