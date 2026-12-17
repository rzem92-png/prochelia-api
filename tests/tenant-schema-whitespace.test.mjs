import test from "node:test";
import assert from "node:assert/strict";
import { resolveTenantContext } from "../src/tenant-context.js";

const organizationSql = `CREATE TABLE organizations (
  id TEXT PRIMARY KEY NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  legal_name TEXT,
  country_code TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','SUSPENDED','ARCHIVED')),
  created_by_user_id TEXT NOT NULL,
  creation_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (
    created_by_user_id,
    creation_key
  )
)`;

const membershipSql = `CREATE TABLE organization_memberships (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN (
    'OWNER','ADMIN','MANAGER','MEMBER','FINANCE',
    'READ_ONLY','CLIENT','INTERVENANT','ENTREPRISE'
  )),
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','SUSPENDED','REVOKED')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (
    organization_id,
    user_id
  )
)`;

const organizationColumns = [
  "id", "slug", "name", "legal_name", "country_code", "status",
  "created_by_user_id", "creation_key", "created_at", "updated_at"
];
const membershipColumns = [
  "id", "organization_id", "user_id", "role", "status", "created_at", "updated_at"
];

function database() {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        async all() {
          calls.push({ sql, values: [] });
          if (sql.includes("sqlite_master")) {
            return { results: [
              { name: "organizations", sql: organizationSql },
              { name: "organization_memberships", sql: membershipSql }
            ] };
          }
          if (sql.includes("PRAGMA table_info(organizations)")) {
            return { results: organizationColumns.map(name => ({ name })) };
          }
          if (sql.includes("PRAGMA table_info(organization_memberships)")) {
            return { results: membershipColumns.map(name => ({ name })) };
          }
          return { results: [] };
        },
        bind(...values) {
          return {
            async all() {
              calls.push({ sql, values });
              return { results: [{
                id: "org-a", slug: "org-a", name: "Org A",
                country_code: "FR", role: "OWNER"
              }] };
            }
          };
        }
      };
    }
  };
}

test("tenant schema accepts canonical UNIQUE constraints split across SQL whitespace", async () => {
  const DB = database();
  const result = await resolveTenantContext(
    new Request("https://api.test/api/tenant/context"),
    { DB },
    { user: { id: "user-a" } }
  );

  assert.equal(result.ok, true);
  assert.equal(result.tenant.id, "org-a");
  assert.ok(DB.calls.some(call => call.sql.includes("FROM organization_memberships m")));
});
