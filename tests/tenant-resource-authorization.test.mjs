import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { readTenantResource, listTenantResources, readTenantChildResource, listTenantChildResources } from "../src/tenant-resource-authorization.js";

const migration = readFileSync(new URL("../migrations-preview-canonical/0023_tenant_workspace_foundation.sql", import.meta.url), "utf8");

function makeD1() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  sqlite.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY, role TEXT NOT NULL, email TEXT, first_name TEXT, last_name TEXT,
      phone TEXT, status TEXT NOT NULL, created_at TEXT, updated_at TEXT
    );
    CREATE TABLE sessions (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
      token_hash TEXT NOT NULL, expires_at TEXT NOT NULL
    );
  `);
  sqlite.exec(migration);
  sqlite.exec(`
    INSERT INTO users(id,role,email,first_name,last_name,status,created_at,updated_at)
    VALUES ('u1','client','u1@example.test','One','User','active','2026-01-01','2026-01-01'),
           ('u2','client','u2@example.test','Two','User','active','2026-01-01','2026-01-01');
    INSERT INTO sessions(id,user_id,token_hash,expires_at)
    VALUES ('s1','u1','hash-u1','2099-01-01'),
           ('s2','u2','hash-u2','2099-01-01'),
           ('expired','u1','hash-expired','2000-01-01');
    INSERT INTO tenants(id,kind,display_name,country_code,created_by_user_id)
    VALUES ('t1','PERSONAL','Workspace One','FR','u1'),
           ('t2','ORGANIZATION','Company Two','BE','u1'),
           ('t3','ORGANIZATION','Workspace Three','DZ','u2');
    INSERT INTO tenant_memberships(id,tenant_id,user_id,role,status,accepted_at)
    VALUES ('m1','t1','u1','OWNER','ACTIVE','2026-01-01'),
           ('m2','t2','u1','MEMBER','ACTIVE','2026-01-01'),
           ('m3','t3','u2','OWNER','ACTIVE','2026-01-01');
    INSERT INTO tenant_session_context(session_id,tenant_id)
    VALUES ('s1','t1'),('s2','t3');
    CREATE TABLE tenant_test_resources(
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id),
      title TEXT NOT NULL, sensitive TEXT
    );
    INSERT INTO tenant_test_resources(id,tenant_id,title,sensitive)
    VALUES ('a1','t1','A-1','private-a1'),
           ('a2','t1','A-2','private-a2'),
           ('a3','t1','A-3','private-a3'),
           ('0b1','t2','B-0','private-b0'),
           ('b1','t2','B-1','private-b1'),
           ('b2','t2','B-2','private-b2'),
           ('c1','t3','C-1','private-c1');
    CREATE TABLE tenant_test_child_resources(
      id TEXT PRIMARY KEY, parent_resource_id TEXT NOT NULL, label TEXT NOT NULL, secret TEXT
    );
    INSERT INTO tenant_test_child_resources(id,parent_resource_id,label,secret)
    VALUES ('child-0','b1','Foreign Child Before Tenant A IDs','secret-b0'),
           ('child-a1','a1','Child A1','secret-a1'),
           ('child-a2','a2','Child A2','secret-a2'),
           ('child-b1','b1','Child B1','secret-b1'),
           ('child-c1','c1','Child C1','secret-c1'),
           ('child-orphan','missing-parent','Orphan','secret-orphan');
  `);
  const d1 = {
    prepare(sql) {
      let params = [];
      return {
        bind(...values) { params = values; return this; },
        all() { return { success: true, results: sqlite.prepare(sql).all(...params) }; }
      };
    }
  };
  return { sqlite, d1 };
}

const base = { table: "tenant_test_resources", columns: ["id", "tenant_id", "title"], sessionId: "s1", userId: "u1" };

test("single-resource read binds session-selected tenant in SQL and hides a foreign ID even for another membership", async () => {
  const { d1, sqlite } = makeD1();
  assert.deepEqual(await readTenantResource(d1, { ...base, resourceId: "a1" }), { id: "a1", tenant_id: "t1", title: "A-1" });
  assert.equal(await readTenantResource(d1, { ...base, resourceId: "b1" }), null, "membership in t2 does not grant visibility while t1 is selected");
  sqlite.prepare("UPDATE tenant_session_context SET tenant_id='t2' WHERE session_id='s1'").run();
  assert.deepEqual(await readTenantResource(d1, { ...base, resourceId: "b1" }), { id: "b1", tenant_id: "t2", title: "B-1" });
  assert.equal(await readTenantResource(d1, { ...base, resourceId: "a1" }), null, "changing selected tenant does not expose t1 objects");
});

test("cross-user, mismatched session identity, expired session and unselected context deny reads", async () => {
  const { d1, sqlite } = makeD1();
  assert.equal(await readTenantResource(d1, { ...base, resourceId: "c1", sessionId: "s1", userId: "u2" }), null);
  assert.equal(await readTenantResource(d1, { ...base, resourceId: "a1", sessionId: "expired" }), null);
  sqlite.prepare("DELETE FROM tenant_session_context WHERE session_id='s1'").run();
  assert.equal(await readTenantResource(d1, { ...base, resourceId: "a1" }), null);
});

test("inactive tenant or membership cannot read even if context is stale", async () => {
  const { d1, sqlite } = makeD1();
  sqlite.prepare("UPDATE tenant_memberships SET status='SUSPENDED' WHERE id='m1'").run();
  assert.equal(await readTenantResource(d1, { ...base, resourceId: "a1" }), null);
  sqlite.prepare("UPDATE tenant_memberships SET status='ACTIVE' WHERE id='m1'").run();
  sqlite.prepare("UPDATE tenants SET status='SUSPENDED' WHERE id='t1'").run();
  assert.equal(await readTenantResource(d1, { ...base, resourceId: "a1" }), null);
});

test("required role policy is bound in SQL before list cursor and LIMIT", async () => {
  const { d1, sqlite } = makeD1();
  const statements = [];
  const recordingD1 = {
    prepare(sql) {
      const statement = d1.prepare(sql);
      return {
        bind(...params) {
          statements.push({ sql, params });
          const bound = statement.bind(...params);
          return { all() { return bound.all(); } };
        }
      };
    }
  };

  const resourcePage = await listTenantResources(recordingD1, { ...base, requiredRoles: ["OWNER"], limit: 1 });
  assert.deepEqual(resourcePage.items.map(row => row.id), ["a1"]);
  assert.equal(resourcePage.nextCursor, "a1");
  assert.match(statements[0].sql, /m\.role IN \(\?\)/);
  assert.ok(statements[0].sql.indexOf("m.role IN") < statements[0].sql.indexOf("cursor_r.id"),
    "role filtering must occur before cursor validation and LIMIT");
  assert.deepEqual(statements[0].params, ["s1", "u1", "", "OWNER", "", "", 2]);

  statements.length = 0;
  const childPage = await listTenantChildResources(recordingD1, { ...childBase, requiredRoles: ["OWNER"], limit: 1 });
  assert.deepEqual(childPage.items.map(row => row.id), ["child-a1"]);
  assert.equal(childPage.nextCursor, "child-a1");
  assert.match(statements[0].sql, /m\.role IN \(\?\)/);
  assert.ok(statements[0].sql.indexOf("m.role IN") < statements[0].sql.indexOf("cursor_r.id"));
  assert.deepEqual(statements[0].params, ["s1", "u1", "", "OWNER", "", "", 2]);

  statements.length = 0;
  const singleResource = await readTenantResource(recordingD1, { ...base, resourceId: "a1", requiredRoles: ["OWNER", "ADMIN"] });
  assert.deepEqual(singleResource, { id: "a1", tenant_id: "t1", title: "A-1" });
  assert.match(statements[0].sql, /m\\.role IN \\(\\?, \\?\\)/);
  assert.deepEqual(statements[0].params, ["s1", "u1", "a1", "OWNER", "ADMIN"]);

  statements.length = 0;
  const singleChild = await readTenantChildResource(recordingD1, { ...childBase, resourceId: "child-a1", requiredRoles: ["OWNER"] });
  assert.deepEqual(singleChild, { id: "child-a1", parent_resource_id: "a1", label: "Child A1" });
  assert.match(statements[0].sql, /m\\.role IN \\(\\?\\)/);
  assert.deepEqual(statements[0].params, ["s1", "u1", "child-a1", "OWNER"]);

  sqlite.prepare("UPDATE tenant_memberships SET role='MEMBER' WHERE id='m1'").run();
  const denied = await listTenantResources(recordingD1, { ...base, requiredRoles: ["OWNER"], limit: 1 });
  assert.deepEqual(denied, { items: [], nextCursor: null }, "role-denied list should return no page");
});

test("route-level role allowlist is enforced inside the same scoped query", async () => {
  const { d1, sqlite } = makeD1();
  assert.deepEqual(await readTenantResource(d1, { ...base, resourceId: "a1", requiredRoles: ["OWNER"] }), { id: "a1", tenant_id: "t1", title: "A-1" });
  sqlite.prepare("UPDATE tenant_session_context SET tenant_id='t2' WHERE session_id='s1'").run();
  assert.equal(await readTenantResource(d1, { ...base, resourceId: "b1", requiredRoles: ["OWNER", "ADMIN"] }), null);
  assert.deepEqual(await readTenantResource(d1, { ...base, resourceId: "b1", requiredRoles: ["MEMBER"] }), { id: "b1", tenant_id: "t2", title: "B-1" });
});

test("list reads are tenant-scoped, bounded and cursor-stable", async () => {
  const { d1 } = makeD1();
  const first = await listTenantResources(d1, { ...base, limit: 2 });
  assert.deepEqual(first.items.map(row => row.id), ["a1", "a2"]);
  assert.equal(first.nextCursor, "a2");
  const second = await listTenantResources(d1, { ...base, limit: 2, cursor: first.nextCursor });
  assert.deepEqual(second.items.map(row => row.id), ["a3"]);
  assert.equal(second.nextCursor, null);
  assert.ok([...first.items, ...second.items].every(row => row.tenant_id === "t1"));
  const foreignCursor = await listTenantResources(d1, { ...base, limit: 2, cursor: "0b1" });
  assert.deepEqual(foreignCursor, { items: [], nextCursor: null }, "foreign cursor must not start or skip a tenant list");
});

test("missing resources are indistinguishable from foreign-tenant resources", async () => {
  const { d1 } = makeD1();
  assert.equal(await readTenantResource(d1, { ...base, resourceId: "missing" }), null);
  assert.equal(await readTenantResource(d1, { ...base, resourceId: "c1" }), null);
});

test("invalid identifiers, columns, role policies and identity fail before any D1 query", async () => {
  let calls = 0;
  const spy = { prepare() { calls++; throw new Error("unexpected query"); } };
  await assert.rejects(readTenantResource(spy, { ...base, resourceId: "a1", table: "tenant_test_resources; DROP TABLE users" }), /TENANT_RESOURCE_TABLE_INVALID/);
  await assert.rejects(readTenantResource(spy, { ...base, resourceId: "a1", columns: ["id", "tenant_id", "*"] }), /TENANT_RESOURCE_COLUMNS_INVALID/);
  await assert.rejects(readTenantResource(spy, { ...base, resourceId: "a1", columns: ["id", "tenant_id", "__tenant_role"] }), /TENANT_RESOURCE_COLUMNS_INVALID/);
  await assert.rejects(readTenantResource(spy, { ...base, resourceId: "a1", requiredRoles: ["SUPERUSER"] }), /TENANT_RESOURCE_ROLE_POLICY_INVALID/);
  await assert.rejects(listTenantResources(spy, { ...base, limit: 51 }), /TENANT_RESOURCE_LIMIT_INVALID/);
  await assert.rejects(readTenantResource(spy, { ...base, resourceId: "a1", sessionId: "" }), /TENANT_RESOURCE_AUTH_IDENTITY_REQUIRED/);
  assert.equal(calls, 0);
});

test("D1 unsuccessful or malformed result fails closed instead of returning empty visibility", async () => {
  const failed = { prepare() { return { bind() { return this; }, all() { return { success: false, results: [] }; } }; } };
  await assert.rejects(readTenantResource(failed, { ...base, resourceId: "a1" }), /TENANT_RESOURCE_QUERY_FAILED/);
  const malformed = { prepare() { return { bind() { return this; }, all() { return { success: true, results: [{}] }; } }; } };
  await assert.rejects(readTenantResource(malformed, { ...base, resourceId: "a1" }), /TENANT_RESOURCE_RESULT_INVALID/);
  await assert.rejects(listTenantResources(failed, base), /TENANT_RESOURCE_QUERY_FAILED/);
});


const childBase = {
  table: "tenant_test_child_resources",
  parentTable: "tenant_test_resources",
  parentIdColumn: "parent_resource_id",
  columns: ["id", "parent_resource_id", "label"],
  sessionId: "s1",
  userId: "u1"
};

test("child reads inherit tenant scope from the parent and hide foreign or orphan IDs", async () => {
  const { d1, sqlite } = makeD1();
  assert.deepEqual(await readTenantChildResource(d1, { ...childBase, resourceId: "child-a1" }), {
    id: "child-a1", parent_resource_id: "a1", label: "Child A1"
  });
  assert.equal(await readTenantChildResource(d1, { ...childBase, resourceId: "child-b1" }), null,
    "membership in the foreign parent tenant does not override the selected tenant");
  assert.equal(await readTenantChildResource(d1, { ...childBase, resourceId: "child-orphan" }), null,
    "orphan children are not readable because the parent join fails");
  sqlite.prepare("UPDATE tenant_session_context SET tenant_id='t2' WHERE session_id='s1'").run();
  assert.deepEqual(await readTenantChildResource(d1, { ...childBase, resourceId: "child-b1" }), {
    id: "child-b1", parent_resource_id: "b1", label: "Child B1"
  });
});

test("child list pagination is tenant-scoped through parent joins", async () => {
  const { d1 } = makeD1();
  const first = await listTenantChildResources(d1, { ...childBase, limit: 1 });
  assert.deepEqual(first.items.map(row => row.id), ["child-a1"]);
  assert.equal(first.nextCursor, "child-a1");
  const second = await listTenantChildResources(d1, { ...childBase, limit: 1, cursor: first.nextCursor });
  assert.deepEqual(second.items.map(row => row.id), ["child-a2"]);
  assert.equal(second.nextCursor, null);
  assert.ok([...first.items, ...second.items].every(row => row.parent_resource_id.startsWith("a")));
  const foreignCursor = await listTenantChildResources(d1, { ...childBase, limit: 1, cursor: "child-0" });
  assert.deepEqual(foreignCursor, { items: [], nextCursor: null }, "foreign-parent cursor must not affect selected-tenant child pagination");
  const missingCursor = await listTenantChildResources(d1, { ...childBase, limit: 1, cursor: "not-present" });
  assert.deepEqual(missingCursor, { items: [], nextCursor: null }, "unknown cursor should fail closed");
});

test("child scope configuration and D1 failures fail closed before returning data", async () => {
  let calls = 0;
  const spy = { prepare() { calls++; throw new Error("unexpected query"); } };
  await assert.rejects(readTenantChildResource(spy, { ...childBase, resourceId: "child-a1", parentTable: "parent;DROP" }), /TENANT_RESOURCE_PARENT_TABLE_INVALID/);
  await assert.rejects(readTenantChildResource(spy, { ...childBase, resourceId: "child-a1", parentIdColumn: "parent_id OR 1=1" }), /TENANT_RESOURCE_PARENT_FK_INVALID/);
  assert.equal(calls, 0);
  const failed = { prepare() { return { bind() { return this; }, all() { return { success: false, results: [] }; } }; } };
  await assert.rejects(readTenantChildResource(failed, { ...childBase, resourceId: "child-a1" }), /TENANT_RESOURCE_QUERY_FAILED/);
  const malformed = { prepare() { return { bind() { return this; }, all() { return { success: true, results: [{ id: "child-a1", parent_resource_id: "a1", label: "Child A1", __tenant_id: "t1", __tenant_context_id: "t2", __tenant_role: "OWNER" }] }; } }; } };
  await assert.rejects(readTenantChildResource(malformed, { ...childBase, resourceId: "child-a1" }), /TENANT_RESOURCE_RESULT_INVALID/);
});
