import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/index.js";

function makeD1({ allResult, allError } = {}) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`
    CREATE TABLE prestations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      internal_notes TEXT,
      pricing_policy_json TEXT
    );
  `);
  sqlite.prepare("INSERT INTO prestations(id,name,description,active,internal_notes,pricing_policy_json) VALUES(?,?,?,?,?,?)")
    .run("svc-active","Aide à domicile","Service public",1,"manager-only",'{"commission":"internal"}');
  sqlite.prepare("INSERT INTO prestations(id,name,description,active,internal_notes,pricing_policy_json) VALUES(?,?,?,?,?,?)")
    .run("svc-inactive","Service suspendu","Ne doit pas apparaître",0,"manager-only",'{"commission":"internal"}');
  const seen = [];
  const db = {
    prepare(sql) {
      seen.push(sql);
      return {
        async all() { if (allError) throw allError; return allResult ?? { success: true, results: sqlite.prepare(sql).all() }; },
        async first() { return sqlite.prepare(sql).get() ?? null; },
        async run() { return { meta: { changes: 0 } }; }
      };
    }
  };
  return { db, sqlite, seen };
}

test("public catalogue exposes active rows only and allowlisted columns", async () => {
  const { db, sqlite, seen } = makeD1();
  const before = sqlite.totalChanges;
  const response = await worker.fetch(new Request("https://api.example.test/api/prestations"), { DB: db });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const payload = await response.json();
  assert.equal(payload.total, 1);
  assert.deepEqual(payload.prestations, [{
    id: "svc-active",
    name: "Aide à domicile",
    description: "Service public",
    active: 1
  }]);
  assert.match(seen[0], /SELECT\s+id,\s*name,\s*description,\s*active/i);
  assert.match(seen[0], /WHERE\s+active\s*=\s*1/i);
  assert.doesNotMatch(seen[0], /SELECT\s+\*/i);
  assert.equal(sqlite.totalChanges, before, "catalogue GET must not write to D1");
});

test("catalogue fails closed when D1 is unavailable", async () => {
  const response = await worker.fetch(new Request("https://api.example.test/api/prestations"), {});
  assert.equal(response.status, 503);
  const payload = await response.json();
  assert.equal(payload.database, false);
});


test("catalogue fails closed for failed or malformed D1 envelopes", async () => {
  const invalidResults = [
    { success: false, results: [] },
    { success: true },
    { success: true, results: null },
    { success: true, results: "not-an-array" },
    { results: [] }
  ];
  for (const allResult of invalidResults) {
    const { db } = makeD1({ allResult });
    const response = await worker.fetch(new Request("https://api.example.test/api/prestations"), { DB: db });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { ok: false, error: "CATALOGUE_UNAVAILABLE" });
  }
  const { db: throwingDb } = makeD1({ allError: new Error("private database details") });
  const thrownResponse = await worker.fetch(new Request("https://api.example.test/api/prestations"), { DB: throwingDb });
  assert.equal(thrownResponse.status, 503);
  assert.deepEqual(await thrownResponse.json(), { ok: false, error: "CATALOGUE_UNAVAILABLE" });
});

test("a genuinely empty successful catalogue remains HTTP 200", async () => {
  const { db } = makeD1({ allResult: { success: true, results: [] } });
  const response = await worker.fetch(new Request("https://api.example.test/api/prestations"), { DB: db });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, source: "D1", total: 0, prestations: [] });
});
