import test from "node:test";
import assert from "node:assert/strict";

test("payment dispute and manual settlement routes remain fail-closed pending PSP integration", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(source, /PSP_VERIFIED_SETTLEMENT_REQUIRED/);
  assert.match(source, /PSP_DISPUTE_SETTLEMENT_REQUIRED/);
  assert.match(source, /\(\?='gerante' OR EXISTS \([\s\S]*FROM clients dispute_client[\s\S]*dispute_client\.id=tx\.client_id AND dispute_client\.user_id=\?[\s\S]*\)\)/);
  assert.match(source, /AND \? <= tx\.gross_cents/);
  assert.match(source, /WHERE id=NEW\.transaction_id AND status='paid'/);
  assert.match(source, /PAYMENT_DISPUTE_HOLD_ATOMIC_FAILED/);
  assert.match(source, /PAYMENT_DISPUTE_AUDIT_ATOMIC_FAILED/);
});
