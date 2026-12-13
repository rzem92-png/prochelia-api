import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import worker from "../src/index.js";

function sessionDb(role) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        async run() {
          calls.push({sql, values:[]});
          return {meta:{changes:1}};
        },
        bind(...values) {
          return {
            async first() {
              if (sql.includes("FROM sessions s")) {
                return {
                  id: "user-1",
                  role,
                  email: "test@example.invalid",
                  first_name: "Test",
                  last_name: "User",
                  phone: null,
                  status: "active",
                  created_at: "2026-01-01T00:00:00.000Z",
                  updated_at: "2026-01-01T00:00:00.000Z",
                  session_id: "session-1"
                };
              }
              return null;
            },
            async run() {
              calls.push({sql, values});
              return {meta:{changes:1}};
            },
            async all() { return {results:[]}; }
          };
        }
      };
    }
  };
}

test("complaint creation rejects a client while resource ownership is not enforced", async () => {
  const DB = sessionDb("client");
  const token = "belybuz-test-session";
  // The fake D1 resolves the session row; no complaint insert may be reached.
  const response = await worker.fetch(new Request("https://example.test/api/complaints", {
    method:"POST",
    headers:{
      "content-type":"application/json",
      cookie:"prochelia_session="+token
    },
    body:JSON.stringify({
      category:"reclamation_client",
      client_id:"another-client",
      company_id:"another-company",
      mission_id:"another-tenant-mission"
    })
  }), {DB});
  assert.equal(response.status,403);
  assert.equal((await response.json()).error,"RESOURCE_OWNERSHIP_REQUIRED");
  assert.equal(DB.calls.some(x=>/INSERT INTO complaints/i.test(x.sql)),false);
});
