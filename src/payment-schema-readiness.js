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

// Deliberately closed until the complete tenant-scoped payment route contract
// exists. The current candidate routes still query/write by user, mission,
// transaction or payout IDs without consistently binding tenant_id. A schema
// presence check alone must never make those routes ready.
export const PAYMENT_TENANT_SCOPE_GATES = Object.freeze({
  authenticatedSessionTenantContext: false,
  tenantScopedReadPredicates: false,
  tenantScopedWritePredicates: false,
  providerWebhookTenantResolution: false,
  legacyFinancialRowBackfillAndReconciliation: false,
});

const PAYMENT_TENANT_SCOPE_READY = Object.values(PAYMENT_TENANT_SCOPE_GATES).every(Boolean);

/** Fail-closed readiness for migration-managed, tenant-scoped payment tables. */
export async function paymentSchemaReady(db) {
  // No payment route may pass readiness while any tenant-scope release gate is
  // incomplete. Return before touching D1: readiness must remain read-only.
  if (!PAYMENT_TENANT_SCOPE_READY) return false;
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
