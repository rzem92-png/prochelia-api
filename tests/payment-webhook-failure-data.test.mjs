import test from "node:test";
import assert from "node:assert/strict";
import { safeProviderFailureCode, safeProviderFailureMessage } from "../src/index.js";

test("only allowlisted provider failure codes are persisted", () => {
  assert.equal(safeProviderFailureCode("insufficient_funds"), "INSUFFICIENT_FUNDS");
  assert.equal(safeProviderFailureCode("timeout"), "TIMEOUT");
  assert.equal(safeProviderFailureCode("account_invalid: private details"), "ACCOUNT_INVALID");
  assert.equal(safeProviderFailureCode("Jane Doe jane@example.com"), null);
  assert.equal(safeProviderFailureCode("SQLITE_ERROR: select * from wallets"), null);
  assert.equal(safeProviderFailureCode(""), null);
  assert.equal(safeProviderFailureCode(null), null);
});

test("provider error message is never stored verbatim", () => {
  const sensitive = "Bank account 123456789 and jane@example.com failed";
  const stored = safeProviderFailureMessage(sensitive);
  assert.equal(stored, "Le versement n'a pas abouti. Contactez le support.");
  assert.ok(!stored.includes("123456789"));
  assert.ok(!stored.includes("jane@example.com"));
  assert.equal(safeProviderFailureMessage(""), null);
  assert.equal(safeProviderFailureMessage(undefined), null);
});
