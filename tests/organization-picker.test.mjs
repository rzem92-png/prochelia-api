import test from "node:test";
import assert from "node:assert/strict";
import { listMyOrganizations } from "../src/index.js";

function fixture({ rows = [], fail = false } = {}) {
  const calls = [];
  const env = {
    DB: {
      prepare(sql) {
        return {
          bind(...params) {
            return {
              async all() {
                calls.push({ sql, params });
                if (fail) throw new Error("simulated D1 error");
                return { results: rows };
              }
            };
          }
        };
      }
    }
  };
  return { env, calls };
}
const request = new Request("https://api.example.test/api/organizations");

test("organization picker requires an authenticated session", async () => {
  const { env, calls } = fixture();
  const response = await listMyOrganizations(request, env, async () => null);
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "UNAUTHENTICATED");
  assert.equal(calls.length, 0);
});

test("organization picker returns only active organizations belonging to the authenticated user", async () => {
  const rows = [
    { organization_id: "org-a", display_name: "Alpha", membership_role: "OWNER" },
    { organization_id: "org-b", display_name: "Beta", membership_role: "MANAGER" }
  ];
  const { env, calls } = fixture({ rows });
  const response = await listMyOrganizations(request, env, async () => ({ user: { id: "user-1" } }));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.items, rows);
  assert.deepEqual(body.pagination, { offset: 0, limit: 100, returned: 2, has_more: false, next_offset: null });
  assert.match(calls[0].sql, /m\.user_id=\?/);
  assert.match(calls[0].sql, /m\.status='active'/);
  assert.match(calls[0].sql, /o\.status='active'/);
  assert.deepEqual(calls[0].params, ["user-1", 101, 0]);
  assert.doesNotMatch(calls[0].sql, /SELECT \*|password|email|phone/);
});

test("organization picker caps the response and signals when more memberships exist", async () => {
  const rows = Array.from({ length: 101 }, (_, i) => ({
    organization_id: "org-" + i, display_name: "Company " + i, membership_role: "MANAGER"
  }));
  const { env } = fixture({ rows });
  const response = await listMyOrganizations(request, env, async () => ({ user: { id: "user-1" } }));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.items.length, 100);
  assert.deepEqual(body.pagination, { offset: 0, limit: 100, returned: 100, has_more: true, next_offset: 100 });
});

test("organization picker fails closed when D1 is unavailable", async () => {
  const { env } = fixture({ fail: true });
  const response = await listMyOrganizations(request, env, async () => ({ user: { id: "user-1" } }));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "ORGANIZATION_LIST_UNAVAILABLE");
});

test("organization picker route is GET-only", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(source, /url\.pathname === '\/api\/organizations'[\s\S]*?request\.method !== 'GET'/);
});

test("organization picker validates bounded pagination before database access", async () => {
  const { env, calls } = fixture();
  const invalid = new Request("https://api.example.test/api/organizations?offset=-1&limit=101");
  const response = await listMyOrganizations(invalid, env, async () => ({ user: { id: "user-1" } }));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, "INVALID_PAGINATION");
  assert.equal(calls.length, 0);
});

test("organization picker returns the requested page with a deterministic next offset", async () => {
  const rows = Array.from({ length: 11 }, (_, i) => ({
    organization_id: "org-" + (i + 10), display_name: "Company " + i, membership_role: "MANAGER"
  }));
  const { env, calls } = fixture({ rows });
  const page = new Request("https://api.example.test/api/organizations?offset=100&limit=10");
  const response = await listMyOrganizations(page, env, async () => ({ user: { id: "user-1" } }));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.items.length, 10);
  assert.deepEqual(body.pagination, { offset: 100, limit: 10, returned: 10, has_more: true, next_offset: 110 });
  assert.deepEqual(calls[0].params, ["user-1", 11, 100]);
});
