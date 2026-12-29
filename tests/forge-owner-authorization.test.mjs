import test from "node:test";
import assert from "node:assert/strict";
import { authorizeForgeOwner } from "../src/index.js";

const ORG = "org-preview-1";
const COOKIE = `prochelia_session=${"s".repeat(48)}`;

function makeRequest(cookie = COOKIE) {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  return new Request("https://api.example.test/api/forge/nexus/queue", { method:"POST", headers });
}

function makeEnv({ session = null, membership = null, membershipError = false } = {}) {
  const queries = [];
  return {
    queries,
    DB: {
      prepare(sql) {
        return {
          bind(...params) {
            return {
              async first() {
                queries.push({ sql, params });
                if (sql.includes("FROM sessions s")) return session;
                if (sql.includes("FROM organization_memberships m")) {
                  if (membershipError) throw new Error("D1 membership read unavailable");
                  return membership?.membership_role === "OWNER" ? membership : null;
                }
                throw new Error("Unexpected D1 query");
              }
            };
          }
        };
      }
    }
  };
}

const activeSession = {
  id:"user-1", role:"CLIENT", email:"owner@example.test",
  first_name:"Test", last_name:"Owner", phone:null, status:"active",
  created_at:"2026-01-01T00:00:00Z", updated_at:"2026-01-01T00:00:00Z",
  session_id:"session-1"
};

test("canonical FORGE authorizer accepts only an active session and active OWNER membership", async () => {
  const env = makeEnv({ session:activeSession, membership:{ membership_role:"OWNER" } });
  const result = await authorizeForgeOwner(makeRequest(), env, ORG);
  assert.deepEqual(result, {
    ok:true, user_id:"user-1", organization_id:ORG, role:"OWNER"
  });
  assert.equal(env.queries.length, 2);
  assert.match(env.queries[1].sql, /m\.status='active'/);
  assert.match(env.queries[1].sql, /o\.status='active'/);
  assert.match(env.queries[1].sql, /m\.role='OWNER'/);
  assert.deepEqual(env.queries[1].params, ["user-1", ORG]);
});

test("canonical FORGE authorizer rejects a missing session before membership lookup", async () => {
  const env = makeEnv({ session:null, membership:{ membership_role:"OWNER" } });
  const result = await authorizeForgeOwner(makeRequest(null), env, ORG);
  assert.deepEqual(result, { ok:false, status:401, error:"UNAUTHENTICATED" });
  assert.equal(env.queries.length, 0);
});

test("canonical FORGE authorizer rejects inactive sessions", async () => {
  const env = makeEnv({ session:{ ...activeSession, status:"disabled" }, membership:{ membership_role:"OWNER" } });
  const result = await authorizeForgeOwner(makeRequest(), env, ORG);
  assert.deepEqual(result, { ok:false, status:401, error:"UNAUTHENTICATED" });
  assert.equal(env.queries.length, 1);
});

test("canonical FORGE authorizer rejects MANAGER membership", async () => {
  const env = makeEnv({ session:activeSession, membership:{ membership_role:"MANAGER" } });
  const result = await authorizeForgeOwner(makeRequest(), env, ORG);
  assert.deepEqual(result, { ok:false, status:403, error:"FORGE_OWNER_MEMBERSHIP_REQUIRED" });
  assert.equal(env.queries.length, 2);
});

test("canonical FORGE authorizer fails closed when D1 membership lookup errors", async () => {
  const env = makeEnv({ session:activeSession, membershipError:true });
  const result = await authorizeForgeOwner(makeRequest(), env, ORG);
  assert.deepEqual(result, { ok:false, status:503, error:"FORGE_MEMBERSHIP_CHECK_UNAVAILABLE" });
  assert.equal(env.queries.length, 2);
});
