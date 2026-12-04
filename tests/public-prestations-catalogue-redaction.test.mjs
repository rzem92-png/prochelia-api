import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function mockDb() {
  const statements = [];
  return {
    statements,
    prepare(sql) {
      statements.push(sql);
      if (sql.includes("FROM prestations")) {
        return {
          async all() {
            return {
              success: true,
              results: [
                { id: "service-1", name: "Aide à domicile", description: "Service actif", active: 1, created_at: "internal-created", updated_at: "internal-updated" },
                { id: "service-2", name: "Jardinage", description: "Autre service actif", active: 1, created_at: "internal-created-2", updated_at: "internal-updated-2" }
              ]
            };
          }
        };
      }
      throw new Error("UNEXPECTED_SQL: " + sql);
    }
  };
}

test("public prestations catalogue returns only explicit active-catalogue fields", async () => {
  const DB = mockDb();
  const response = await worker.fetch(
    new Request("https://example.test/api/prestations"),
    { DB }
  );
  assert.equal(response.status, 200, await response.clone().text());
  const payload = await response.json();

  assert.equal(payload.total, 2);
  assert.deepEqual(payload.prestations, [
    { id: "service-1", name: "Aide à domicile", description: "Service actif" },
    { id: "service-2", name: "Jardinage", description: "Autre service actif" }
  ]);
  const serialized = JSON.stringify(payload);
  for (const privateField of ["created_at", "updated_at", "internal-created", "internal-updated"]) {
    assert.equal(serialized.includes(privateField), false, privateField);
  }
  const query = DB.statements.find(sql => sql.includes("FROM prestations"));
  assert.match(query, /SELECT\s+id\s*,\s*name\s*,\s*description\s+FROM\s+prestations\s+WHERE\s+active\s*=\s*1\s+ORDER BY\s+id/i);
  assert.doesNotMatch(query, /SELECT\s+\*/i);
});

test("public prestations catalogue fails closed when D1 is unavailable", async () => {
  const response = await worker.fetch(
    new Request("https://example.test/api/prestations"),
    {}
  );
  assert.equal(response.status, 503);
  assert.equal((await response.json()).database, false);
});

test("public prestations catalogue fails closed on unsuccessful or malformed D1 results", async () => {
  for (const result of [
    { success: false, results: [] },
    { success: true, results: {} },
    { success: true, results: [null] },
    { success: true, results: [{ id: "service-1", name: 7, description: "invalid" }] },
    { success: true, results: [{ id: "service-1", name: "Service", description: {} }] }
  ]) {
    const DB = {
      prepare() {
        return { async all() { return result; } };
      }
    };
    const response = await worker.fetch(
      new Request("https://example.test/api/prestations"),
      { DB }
    );
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      ok: false,
      error: "PRESTATIONS_CATALOGUE_UNAVAILABLE",
      retryable: true
    });
  }
});
