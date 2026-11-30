import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import worker from "../src/index.js";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("API surface and source comments use current BELYBUZ brand", () => {
  assert.doesNotMatch(source, /PROCHÉLIA/);
  assert.match(source, /BELYBUZ API/);
  assert.match(source, /BELYBUZ/);
  assert.match(source, /filename="belybuz-finance-/);
  assert.match(source, /filename="belybuz-finance-.*csv/);
  assert.doesNotMatch(source, /filename="prochelia-finance-/);
});

test("historical technical event identifiers remain unchanged", () => {
  assert.match(source, /PROCHELIA_SECURITY_CODES/);
});

test("public API info does not advertise unimplemented payment routes", async () => {
  const response = await worker.fetch(new Request("https://example.test/api/info"), {});
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.writes.payments, false);
  assert.deepEqual(payload.payment_capability, { status: "NOT_IMPLEMENTED", write_enabled: false });
  assert.ok(!payload.routes.some(route => route.startsWith("/api/payments/")));
});


test("brand identity endpoint masks stale legacy display fields without mutating its key", async () => {
  const stale = {
    id: "legacy-row",
    brand_key: "PROCHELIA",
    name: "PROCHÉLIA",
    visual_json: "{}",
    uniqueness_policy_json: "{}",
    status: "ACTIVE"
  };
  const db = {
    prepare(sql) {
      return {
        bind() { return this; },
        async run() { return { success: true, meta: { changes: 0 } }; },
        async first() {
          if (sql.includes("SELECT * FROM brand_identity WHERE brand_key='PROCHELIA'")) return stale;
          return null;
        },
        async all() { return { success: true, results: [] }; }
      };
    }
  };
  const response = await worker.fetch(new Request("https://example.test/api/brand/identity"), { DB: db });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.brand.name, "BELYBUZ");
  assert.equal(payload.brand.identity.name, "BELYBUZ");
  assert.equal(payload.brand.identity.brand_key, "PROCHELIA", "legacy database identifier must remain stable");
  assert.equal(JSON.parse(payload.brand.identity.visual_json).primary, "#0D4F4A");
  assert.equal(payload.brand.identity.uniqueness_policy_json.includes("no_claim_of_legal_exclusivity_without_clearance"), true);
  assert.equal(stale.name, "PROCHÉLIA", "projection must not mutate stored/mock row");
});
