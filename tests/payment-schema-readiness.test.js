import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  paymentSchemaReady,
  PAYMENT_TENANT_SCOPE_GATES,
  REQUIRED_PAYMENT_TABLES,
} from "../src/payment-schema-readiness.js";

function dbWithTables(tables) {
  const queries = [];
  return {
    queries,
    prepare(sql) {
      queries.push(sql);
      return {
        bind(name) {
          return {
            async first() {
              return tables.has(name) ? { name } : null;
            },
          };
        },
      };
    },
  };
}

test("payment runtime DDL is removed and guarded routes use read-only readiness", () => {
  const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
  assert.equal(source.includes("ensurePaymentSchema"), false);
  // Six payment handlers plus the production-readiness audit enforce the same fail-closed gate.
  assert.equal(source.split("paymentSchemaReady(env.DB)").length - 1, 7);
});

test("payment readiness stays closed until every tenant-scope release gate is complete", async () => {
  assert.deepEqual(Object.keys(PAYMENT_TENANT_SCOPE_GATES), [
    "authenticatedSessionTenantContext",
    "tenantScopedReadPredicates",
    "tenantScopedWritePredicates",
    "providerWebhookTenantResolution",
    "legacyFinancialRowBackfillAndReconciliation",
  ]);
  assert.ok(Object.values(PAYMENT_TENANT_SCOPE_GATES).every((value) => value === false));

  // Even a database with every legacy payment table must not unlock routes.
  const db = dbWithTables(new Set(REQUIRED_PAYMENT_TABLES));
  assert.equal(await paymentSchemaReady(db), false);
  assert.equal(db.queries.length, 0, "closed readiness must not query or mutate D1");
});

test("payment readiness fails closed for missing DB bindings", async () => {
  assert.equal(await paymentSchemaReady(null), false);
  assert.equal(await paymentSchemaReady({}), false);
});

test("required payment table inventory remains explicit and unique", () => {
  assert.equal(REQUIRED_PAYMENT_TABLES.length, 8);
  assert.equal(new Set(REQUIRED_PAYMENT_TABLES).size, REQUIRED_PAYMENT_TABLES.length);
  assert.deepEqual(REQUIRED_PAYMENT_TABLES, [
    "payment_accounts",
    "wallets",
    "payment_transactions",
    "payout_requests",
    "payment_webhook_events",
    "payment_disputes",
    "payment_reconciliation",
    "payment_audit",
  ]);
});

test("payment V7 and Worker workflows use exact-head checkout and immutable actions", () => {
  for (const name of ["v7-security-tests.yml", "worker-build-validation.yml"]) {
    const workflow = readFileSync(
      new URL("../.github/workflows/" + name, import.meta.url),
      "utf8",
    );
    assert.ok(workflow.includes("ref: ${{ github.event.pull_request.head.sha || github.sha }}"));
    assert.ok(workflow.includes("actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09"));
    assert.ok(workflow.includes("actions/setup-node@a0853c24544627f65ddf259abe73b1d18a591444"));
    assert.ok(workflow.includes("persist-credentials: false"));
  }
});
