import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { readTenantResource, listTenantResources } from "../src/tenant-resource-authorization.js";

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
           ('b1','t2','B-1','private-b1'),
           ('b2','t2','B-2','private-b2'),
           ('c1','t3','C-1','private-c1');
  `);
  const queries = [];
  const d1 = {
    prepare(sql) {
      let params = [];
      return {
        bind(...values) { params = values; return this; },
        all() {
          const recordedParams = [];
          for (let i = 0; i < params.length; i++) recordedParams[i] = params[i];
          queries.push({ sql, params: recordedParams });
          const statement = sqlite.prepare(sql);
          return { success: true, results: Reflect.apply(statement.all, statement, params) };
        }
      };
    }
  };
  return { sqlite, d1, queries };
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

test("route-level role allowlist is enforced by SQL before resource columns are returned", async () => {
  const { d1, sqlite, queries } = makeD1();
  assert.deepEqual(await readTenantResource(d1, { ...base, resourceId: "a1", requiredRoles: ["OWNER"] }), { id: "a1", tenant_id: "t1", title: "A-1" });
  assert.match(queries.at(-1).sql, /m\.role IN \(\?\)/);
  assert.deepEqual(queries.at(-1).params, ["s1", "u1", "a1", "OWNER"]);
  sqlite.prepare("UPDATE tenant_session_context SET tenant_id='t2' WHERE session_id='s1'").run();
  assert.equal(await readTenantResource(d1, { ...base, resourceId: "b1", requiredRoles: ["OWNER", "ADMIN"] }), null);
  assert.match(queries.at(-1).sql, /m\.role IN \(\?, \?\)/);
  assert.deepEqual(queries.at(-1).params, ["s1", "u1", "b1", "OWNER", "ADMIN"]);
  assert.deepEqual(await readTenantResource(d1, { ...base, resourceId: "b1", requiredRoles: ["MEMBER"] }), { id: "b1", tenant_id: "t2", title: "B-1" });
});

test("list reads are tenant-scoped, bounded and cursor-stable", async () => {
  const { d1, queries } = makeD1();
  const first = await listTenantResources(d1, { ...base, limit: 2, requiredRoles: ["OWNER"] });
  assert.match(queries[0].sql, /m\.role IN \(\?\)/);
  assert.deepEqual(queries[0].params, ["s1", "u1", "", "OWNER", "", "", 3]);
  assert.deepEqual(first.items.map(row => row.id), ["a1", "a2"]);
  assert.equal(first.nextCursor, "a2");
  const second = await listTenantResources(d1, { ...base, limit: 2, cursor: first.nextCursor });
  assert.deepEqual(second.items.map(row => row.id), ["a3"]);
  assert.equal(second.nextCursor, null);
  assert.ok([...first.items, ...second.items].every(row => row.tenant_id === "t1"));
  const foreignCursor = await listTenantResources(d1, { ...base, limit: 2, cursor: "b2" });
  assert.deepEqual(foreignCursor, { items: [], nextCursor: null }, "foreign-tenant cursor must not skip into current tenant listing");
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
  for (const reserved of ["__proto__", "prototype", "constructor"]) {
    await assert.rejects(readTenantResource(spy, { ...base, resourceId: "a1", columns: ["id", "tenant_id", reserved] }), /TENANT_RESOURCE_COLUMNS_INVALID/);
  }
  await assert.rejects(readTenantResource(spy, { ...base, resourceId: "a1", requiredRoles: ["SUPERUSER"] }), /TENANT_RESOURCE_ROLE_POLICY_INVALID/);
  await assert.rejects(listTenantResources(spy, { ...base, limit: 51 }), /TENANT_RESOURCE_LIMIT_INVALID/);
  await assert.rejects(readTenantResource(spy, { ...base, resourceId: "a1", sessionId: "" }), /TENANT_RESOURCE_AUTH_IDENTITY_REQUIRED/);
  assert.equal(calls, 0);
});

test("hostile row accessors and proxy reflection traps fail closed without invoking getters", async () => {
  let getterCalls = 0;
  const accessorRow = {
    __tenant_id: "t1",
    __tenant_role: "OWNER",
    id: "a1",
    tenant_id: "t1",
    get title() { getterCalls++; return "secret"; }
  };
  const accessorD1 = {
    prepare() { return { bind() { return this; }, all() { return { success: true, results: [accessorRow] }; } }; }
  };
  await assert.rejects(readTenantResource(accessorD1, { ...base, resourceId: "a1" }), /TENANT_RESOURCE_RESULT_INVALID/);
  assert.equal(getterCalls, 0);

  const hostileProxy = new Proxy({}, {
    getOwnPropertyDescriptor() { throw new Error("HOSTILE_REFLECTION_TRAP"); }
  });
  const proxyD1 = {
    prepare() { return { bind() { return this; }, all() { return { success: true, results: [hostileProxy] }; } }; }
  };
  await assert.rejects(readTenantResource(proxyD1, { ...base, resourceId: "a1" }), /TENANT_RESOURCE_RESULT_INVALID/);
});

test("hostile D1 result envelope and result-array accessors fail closed without invoking getters", async () => {
  let getterCalls = 0;
  const envelope = {};
  Object.defineProperty(envelope, "success", { enumerable: true, get() { getterCalls++; return true; } });
  Object.defineProperty(envelope, "results", { enumerable: true, value: [] });
  const envelopeD1 = {
    prepare() { return { bind() { return this; }, all() { return envelope; } }; }
  };
  await assert.rejects(readTenantResource(envelopeD1, { ...base, resourceId: "a1" }), /TENANT_RESOURCE_QUERY_FAILED/);
  assert.equal(getterCalls, 0);

  const rows = [];
  Object.defineProperty(rows, "0", { enumerable: true, get() { getterCalls++; return {}; } });
  rows.length = 1;
  const arrayD1 = {
    prepare() { return { bind() { return this; }, all() { return { success: true, results: rows }; } }; }
  };
  await assert.rejects(readTenantResource(arrayD1, { ...base, resourceId: "a1" }), /TENANT_RESOURCE_QUERY_FAILED/);
  assert.equal(getterCalls, 0);
});

test("D1 unsuccessful or malformed result fails closed instead of returning empty visibility", async () => {
  const failed = { prepare() { return { bind() { return this; }, all() { return { success: false, results: [] }; } }; } };
  await assert.rejects(readTenantResource(failed, { ...base, resourceId: "a1" }), /TENANT_RESOURCE_QUERY_FAILED/);
  const malformed = { prepare() { return { bind() { return this; }, all() { return { success: true, results: [{}] }; } }; } };
  await assert.rejects(readTenantResource(malformed, { ...base, resourceId: "a1" }), /TENANT_RESOURCE_RESULT_INVALID/);
  await assert.rejects(listTenantResources(failed, base), /TENANT_RESOURCE_QUERY_FAILED/);
});


test("session revocation by logout (session row deletion) and disabled user deny resource reads", async () => {
  const { d1, sqlite } = makeD1();
  sqlite.prepare("DELETE FROM sessions WHERE id='s1'").run();
  assert.equal(await readTenantResource(d1, { ...base, resourceId: "a1" }), null, "deleted/revoked session cannot authorize");
  assert.deepEqual(await listTenantResources(d1, { ...base }), { items: [], nextCursor: null }, "revoked session cannot list");
  sqlite.prepare("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES('s1','u1','hash-u1-restored','2099-01-01')").run();
  sqlite.prepare("UPDATE users SET status='inactive' WHERE id='u1'").run();
  assert.equal(await readTenantResource(d1, { ...base, resourceId: "a1" }), null, "inactive account cannot read even with a session row");
  assert.deepEqual(await listTenantResources(d1, { ...base }), { items: [], nextCursor: null }, "inactive account cannot list");
});


test("tenant authorization remains correct when mutable RegExp, Array and Set prototype methods are poisoned", async () => {
  const { d1 } = makeD1();
  const original = {
    regexpTest: RegExp.prototype.test,
    some: Array.prototype.some,
    includes: Array.prototype.includes,
    map: Array.prototype.map,
    slice: Array.prototype.slice,
    setHas: Set.prototype.has,
    setAdd: Set.prototype.add,
    setValues: Set.prototype.values,
    arrayIterator: Array.prototype[Symbol.iterator],
    arrayIsArray: Array.isArray
  };
  let single;
  let listed;
  try {
    const poison = () => { throw new Error("POISONED_BUILTIN_DISPATCH"); };
    RegExp.prototype.test = poison;
    Array.prototype.some = poison;
    Array.prototype.includes = poison;
    Array.prototype.map = poison;
    Array.prototype.slice = poison;
    Array.prototype[Symbol.iterator] = poison;
    Array.isArray = poison;
    Set.prototype.has = poison;
    Set.prototype.add = poison;
    Set.prototype.values = poison;

    single = await readTenantResource(d1, {
      ...base, resourceId: "a1", requiredRoles: ["OWNER"]
    });
    listed = await listTenantResources(d1, {
      ...base, limit: 2, requiredRoles: ["OWNER"]
    });
  } finally {
    RegExp.prototype.test = original.regexpTest;
    Array.prototype.some = original.some;
    Array.prototype.includes = original.includes;
    Array.prototype.map = original.map;
    Array.prototype.slice = original.slice;
    Array.prototype[Symbol.iterator] = original.arrayIterator;
    Array.isArray = original.arrayIsArray;
    Set.prototype.has = original.setHas;
    Set.prototype.add = original.setAdd;
    Set.prototype.values = original.setValues;
  }
  assert.deepEqual(single, { id: "a1", tenant_id: "t1", title: "A-1" });
  assert.deepEqual(listed.items.map(row => row.id), ["a1", "a2"]);
  assert.equal(listed.nextCursor, "a2");
});


test("tenant resource reads survive hostile mutable RegExp, Array and Set prototype methods", async () => {
  const { d1, queries } = makeD1();
  const saved = {
    regexpTest: RegExp.prototype.test,
    some: Array.prototype.some,
    includes: Array.prototype.includes,
    map: Array.prototype.map,
    slice: Array.prototype.slice,
    iterator: Array.prototype[Symbol.iterator],
    arrayIsArray: Array.isArray,
    setHas: Set.prototype.has,
    setAdd: Set.prototype.add,
    setValues: Set.prototype.values
  };
  let single;
  let listed;
  try {
    const poison = () => { throw new Error("POISONED_BUILTIN_DISPATCH"); };
    RegExp.prototype.test = poison;
    Array.prototype.some = poison;
    Array.prototype.includes = poison;
    Array.prototype.map = poison;
    Array.prototype.slice = poison;
    Array.prototype[Symbol.iterator] = poison;
    Array.isArray = poison;
    Set.prototype.has = poison;
    Set.prototype.add = poison;
    Set.prototype.values = poison;

    single = await readTenantResource(d1, {
      ...base, resourceId: "a1", requiredRoles: ["OWNER"]
    });
    listed = await listTenantResources(d1, {
      ...base, limit: 2, requiredRoles: ["OWNER"]
    });
  } finally {
    RegExp.prototype.test = saved.regexpTest;
    Array.prototype.some = saved.some;
    Array.prototype.includes = saved.includes;
    Array.prototype.map = saved.map;
    Array.prototype.slice = saved.slice;
    Array.prototype[Symbol.iterator] = saved.iterator;
    Array.isArray = saved.arrayIsArray;
    Set.prototype.has = saved.setHas;
    Set.prototype.add = saved.setAdd;
    Set.prototype.values = saved.setValues;
  }

  assert.deepEqual(single, { id: "a1", tenant_id: "t1", title: "A-1" });
  assert.deepEqual(listed.items.map(row => row.id), ["a1", "a2"]);
  assert.equal(listed.nextCursor, "a2");
  assert.deepEqual(queries[0].params, ["s1", "u1", "a1", "OWNER"]);
  assert.deepEqual(queries[1].params, ["s1", "u1", "", "OWNER", "", "", 3]);
});
\ntest("hostile D1 result-array get traps are not invoked when snapshotting its length and rows", async () => {\n  let getCalls = 0;\n  const validRow = { __tenant_id: "t1", __tenant_role: "OWNER", id: "a1", tenant_id: "t1", title: "A-1" };\n  const hostileRows = new Proxy([validRow], {\n    get(target, property, receiver) {\n      getCalls++;\n      throw new Error("HOSTILE_ARRAY_GET_TRAP:" + String(property));\n    }\n  });\n  const d1 = {\n    prepare() { return { bind() { return this; }, all() { return { success: true, results: hostileRows }; } }; }\n  };\n  assert.deepEqual(await readTenantResource(d1, { ...base, resourceId: "a1" }), { id: "a1", tenant_id: "t1", title: "A-1" });\n  assert.equal(getCalls, 0, "array length and row slots must be read from own data descriptors");\n});\n