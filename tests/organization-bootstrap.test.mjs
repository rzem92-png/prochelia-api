import test from "node:test";
import assert from "node:assert/strict";
import { createFirstOrganizationForOwner } from "../src/organization-bootstrap.js";

function fakeD1(results) {
  const statements = [];
  return {
    statements,
    prepare(sql) {
      const statement = {
        sql,
        values: [],
        bind(...values) {
          this.values = values;
          return this;
        }
      };
      statements.push(statement);
      return statement;
    },
    async batch(batchStatements) {
      assert.equal(batchStatements.length, 2);
      return results;
    }
  };
}

test("first organization bootstrap atomically grants OWNER to the authenticated initial manager", async () => {
  const db = fakeD1([
    { meta: { changes: 1 } },
    { meta: { changes: 1 } }
  ]);
  const result = await createFirstOrganizationForOwner(db, {
    userId: "manager-1",
    displayName: "BELYBUZ France",
    legalName: "BELYBUZ France SAS",
    countryCode: "FR"
  });

  assert.equal(result.created, true);
  assert.match(result.organizationId, /^[0-9a-f-]{36}$/i);
  assert.match(db.statements[0].sql, /NOT EXISTS \(SELECT 1 FROM organizations\)/);
  assert.match(db.statements[0].sql, /role = 'gerante' AND status = 'active'/);
  assert.match(db.statements[1].sql, /'OWNER', 'active'/);
  assert.deepEqual(db.statements[0].values.slice(1), ["BELYBUZ France SAS", "BELYBUZ France", "FR", "manager-1", "manager-1"]);
  assert.equal(db.statements[1].values[2], "manager-1");
});

test("first organization bootstrap fails closed when another organization already exists", async () => {
  const db = fakeD1([
    { meta: { changes: 0 } },
    { meta: { changes: 0 } }
  ]);
  const result = await createFirstOrganizationForOwner(db, {
    userId: "manager-1",
    displayName: "BELYBUZ France",
    countryCode: "FR"
  });

  assert.equal(result.created, false);
  assert.equal(result.organizationId, null);
  assert.equal(result.reason, "BOOTSTRAP_ALREADY_USED_OR_NOT_ELIGIBLE");
});

test("first organization bootstrap rejects invalid country codes before D1 writes", async () => {
  const db = fakeD1([]);
  const result = await createFirstOrganizationForOwner(db, {
    userId: "manager-1",
    displayName: "BELYBUZ",
    countryCode: "FRA"
  });
  assert.equal(result.created, false);
  assert.equal(result.reason, "INVALID_INPUT");
  assert.equal(db.statements.length, 0);
});

test("first organization bootstrap requires both organization and OWNER membership inserts", async () => {
  const db = fakeD1([
    { meta: { changes: 1 } },
    { meta: { changes: 0 } }
  ]);
  const result = await createFirstOrganizationForOwner(db, {
    userId: "manager-1",
    displayName: "BELYBUZ",
    countryCode: "FR"
  });
  assert.equal(result.created, false);
  assert.equal(result.organizationId, null);
});
