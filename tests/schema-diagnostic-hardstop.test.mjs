import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function mockDb() {
  const statements = [];
  return {
    statements,
    DB: {
      prepare(sql) {
        statements.push(sql);
        return {
          bind() { return this; },
          first() { return null; },
          all() { return { success: true, results: [] }; },
          run() { return { success: true }; }
        };
      }
    }
  };
}

test("schema diagnostics are denied before D1 and disclose no schema metadata", async () => {
  const { statements, DB } = mockDb();
  for (const path of ["/api/core/schema", "/api/missions/schema"]) {
    const response = await worker.fetch(new Request("https://example.test" + path), { DB });
    assert.equal(response.status, 503, path);
    const payload = await response.json();
    assert.equal(payload.error, "OPERATIONAL_TENANT_SCOPE_NOT_READY");
    assert.equal(payload.read_enabled, false);
    assert.equal(payload.write_enabled, false);
    assert.equal(payload.tenant_scoped, false);
    assert.equal(Object.hasOwn(payload, "tables"), false);
    assert.equal(Object.hasOwn(payload, "create_sql"), false);
    assert.equal(Object.hasOwn(payload, "total_rows"), false);
  }
  assert.equal(statements.length, 0, "schema diagnostics must be stopped before D1");
});

test("schema diagnostic path aliases remain blocked before D1", async () => {
  const { statements, DB } = mockDb();
  for (const path of [
    "/api//core/schema",
    "/api/%63ore/schema",
    "/api/%2563ore/schema",
    "/api/missions/./schema",
    "/api/unsafe/../missions/schema",
    "/API/CORE/SCHEMA",
    "/API/MISSIONS/SCHEMA/",
    "/api/core%2fschema",
    "/api/missions/schema/?include=create_sql",
    "/api/%256dissions/schema"
  ]) {
    const response = await worker.fetch(new Request("https://example.test" + path), { DB });
    assert.equal(response.status, 503, path);
    assert.equal((await response.json()).error, "OPERATIONAL_TENANT_SCOPE_NOT_READY", path);
  }
  assert.equal(statements.length, 0);
});

test("malformed and over-encoded schema paths fail closed before D1", async () => {
  const { statements, DB } = mockDb();
  const response = await worker.fetch(new Request("https://example.test/api/core/%2525252525252525252fschema"), { DB });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, "INVALID_PATH_ENCODING");
  assert.equal(statements.length, 0);
});

test("schema diagnostics reject unsupported methods before D1", async () => {
  const { statements, DB } = mockDb();
  for (const [path, method] of [
    ["/api/core/schema", "POST"],
    ["/api/missions/schema", "PUT"],
    ["/api/core/schema", "HEAD"],
    ["/api/missions/schema", "OPTIONS"]
  ]) {
    const response = await worker.fetch(new Request("https://example.test" + path, { method }), { DB });
    assert.equal(response.status, 405, path);
    assert.equal(response.headers.get("allow"), "GET");
  }
  assert.equal(statements.length, 0);
});

test("schema diagnostics remain blocked when D1 is absent", async () => {
  for (const path of ["/api/core/schema", "/api/missions/schema"]) {
    const response = await worker.fetch(new Request("https://example.test" + path), {});
    assert.equal(response.status, 503, path);
    assert.equal((await response.json()).error, "OPERATIONAL_TENANT_SCOPE_NOT_READY");
  }
});
