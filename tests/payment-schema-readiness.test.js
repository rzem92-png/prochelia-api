import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { paymentSchemaReady, REQUIRED_PAYMENT_TABLES } from "../src/payment-schema-readiness.js";

function dbWithTables(tables, throwOnQuery = false) {
  const queries = [];
  return {
    queries,
    prepare(sql) {
      queries.push(sql);
      return {
        bind(name) {
          return {
            async first() {
              if (throwOnQuery) throw new Error("database unavailable");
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
  assert.ok((source.match(/paymentSchemaReady\\(env.DB\\)/g) || []).length >= 6);
});

test("payment schema readiness is read-only and requires all migration-backed tables", async () => {
  const db = dbWithTables(new Set(REQUIRED_PAYMENT_TABLES));
  assert.equal(await paymentSchemaReady(db), true);
  assert.equal(db.queries.length, REQUIRED_PAYMENT_TABLES.length);
  assert.ok(db.queries.every(sql => /^SELECT\\s+name\\s+FROM\\s+sqlite_master/i.test(sql)));
  assert.equal(db.queries.some(sql => /CREATE|ALTER|INSERT|DELETE|UPDATE/i.test(sql)), false);
});

test("payment schema readiness fails closed for every missing table", async () => {
  for (const missing of REQUIRED_PAYMENT_TABLES) {
    const present = new Set(REQUIRED_PAYMENT_TABLES.filter(table => table !== missing));
    assert.equal(await paymentSchemaReady(dbWithTables(present)), false, `missing table: ${missing}`);
  }
});

test("payment schema readiness fails closed for missing DB and query errors", async () => {
  assert.equal(await paymentSchemaReady(null), false);
  assert.equal(await paymentSchemaReady({}), false);
  assert.equal(await paymentSchemaReady(dbWithTables(new Set(REQUIRED_PAYMENT_TABLES), true)), false);
});
