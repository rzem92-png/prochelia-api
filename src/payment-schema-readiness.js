const REQUIRED_PAYMENT_TABLES = [
  "payment_accounts",
  "wallets",
  "payment_transactions",
  "payout_requests",
  "payment_webhook_events",
  "payment_disputes",
  "payment_reconciliation",
  "payment_audit",
];

/** Read-only readiness check for migration-managed payment tables. */
export async function paymentSchemaReady(db) {
  if (!db || typeof db.prepare !== "function") return false;
  for (const table of REQUIRED_PAYMENT_TABLES) {
    try {
      const row = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=? LIMIT 1").bind(table).first();
      if (!row || row.name !== table) return false;
    } catch {
      return false;
    }
  }
  return true;
}

export { REQUIRED_PAYMENT_TABLES };
