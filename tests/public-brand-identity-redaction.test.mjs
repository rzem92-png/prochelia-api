import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function mockDb() {
  const statements = [];
  return {
    statements,
    prepare(sql) {
      statements.push(sql);
      if (sql.includes("sqlite_master")) {
        return {
          bind(name) {
            return { async first() { return { name }; } };
          }
        };
      }
      if (sql.includes("FROM brand_identity")) {
        return {
          async first() {
            return {
              name: "PROCHÉLIA",
              status: "ACTIVE",
              id: "internal-brand-row-id",
              brand_key: "PROCHELIA",
              visual_json: '{"private":true}',
              uniqueness_policy_json: '{"internal":true}'
            };
          }
        };
      }
      if (sql.includes("FROM brand_assets")) {
        return {
          async all() {
            return {
              success: true,
              results: [{
                asset_type: "LOGO",
                asset_name: "Primary logo",
                version: "v1",
                status: "ACTIVE",
                storage_key: "private/r2/internal/logo.svg",
                checksum: "private-checksum",
                metadata_json: '{"private":true}'
              }]
            };
          }
        };
      }
      throw new Error("UNEXPECTED_SQL: " + sql);
    }
  };
}

test("public brand identity returns only allowlisted metadata", async () => {
  const DB = mockDb();
  const { statements } = DB;
  const response = await worker.fetch(
    new Request("https://example.test/api/brand/identity"),
    { DB, RATE_LIMIT_HASH_SECRET: "test-rate-limit-secret-0123456789abcdef" }
  );
  assert.equal(response.status, 200, await response.clone().text());
  const payload = await response.json();

  assert.deepEqual(payload.brand.identity, {
    name: "PROCHÉLIA",
    status: "ACTIVE"
  });
  assert.deepEqual(payload.brand.assets, [{
    asset_type: "LOGO",
    asset_name: "Primary logo",
    version: "v1",
    status: "ACTIVE"
  }]);

  const serialized = JSON.stringify(payload);
  for (const privateField of [
    "internal-brand-row-id",
    "private/r2/internal/logo.svg",
    "private-checksum",
    "metadata_json",
    "visual_json",
    "uniqueness_policy_json"
  ]) {
    assert.equal(serialized.includes(privateField), false, privateField);
  }

  const identityQuery = statements.find(sql => sql.includes("FROM brand_identity"));
  const assetsQuery = statements.find(sql => sql.includes("FROM brand_assets"));
  assert.match(identityQuery, /SELECT\s+name\s*,\s*status\s+FROM\s+brand_identity/i);
  assert.doesNotMatch(identityQuery, /SELECT\s+\*/i);
  assert.match(assetsQuery, /SELECT\s+asset_type\s*,\s*asset_name\s*,\s*version\s*,\s*status\s+FROM\s+brand_assets/i);
  assert.doesNotMatch(assetsQuery, /storage_key|checksum|metadata_json|SELECT\s+\*/i);
});

test("public brand identity fails closed when its migration-backed schema is unavailable", async () => {
  const DB = {
    prepare() {
      return {
        bind() {
          return { async first() { return null; } };
        }
      };
    }
  };
  const response = await worker.fetch(
    new Request("https://example.test/api/brand/identity"),
    { DB }
  );
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "BRAND_SCHEMA_NOT_READY");
});

test("public brand identity fails closed on malformed asset result shapes", async () => {
  const DB = {
    prepare(sql) {
      if (sql.includes("sqlite_master")) {
        return {
          bind(name) {
            return { async first() { return { name }; } };
          }
        };
      }
      if (sql.includes("FROM brand_identity")) {
        return { async first() { return { name: "PROCHÉLIA", status: "ACTIVE" }; } };
      }
      if (sql.includes("FROM brand_assets")) {
        return {
          async all() {
            return {
              success: true,
              results: [{
                asset_type: "LOGO",
                asset_name: "Primary logo",
                version: { private: "object" },
                status: "ACTIVE"
              }]
            };
          }
        };
      }
      throw new Error("UNEXPECTED_SQL: " + sql);
    }
  };
  const response = await worker.fetch(
    new Request("https://example.test/api/brand/identity"),
    { DB, RATE_LIMIT_HASH_SECRET: "test-rate-limit-secret-0123456789abcdef" }
  );
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "BRAND_METADATA_UNAVAILABLE");
});
