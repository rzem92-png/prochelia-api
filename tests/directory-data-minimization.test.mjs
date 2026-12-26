import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
const start = source.indexOf("export async function directoryList(");
const end = source.indexOf("\nexport async function homeServicesRequests(", start);
assert.ok(start >= 0 && end > start, "directoryList implementation must exist");
const directory = source.slice(start, end);

test("tenant directory requires an authenticated active OWNER or MANAGER membership", () => {
  assert.match(directory, /resolveSession\(request, env\)/);
  assert.match(source, /m\.role IN \('OWNER','MANAGER'\)/);
  assert.match(source, /m\.status = 'active'/);
  assert.match(source, /o\.status = 'active'/);
});

test("client directory returns only fields currently rendered by the frontend", () => {
  assert.match(directory, /SELECT c\.id,c\.city,\s*u\.first_name,u\.last_name,u\.email,u\.status AS user_status/);
  for (const field of ["c.address", "c.postal_code", "u.phone", "c.user_id"]) {
    assert.doesNotMatch(directory, new RegExp(field.replace(".", "\\.")));
  }
});

test("provider directory omits unused contact and commercial details", () => {
  assert.match(directory, /SELECT i\.id,i\.professional_status,i\.service_area,i\.validation_status,\s*u\.first_name,u\.last_name,u\.email,u\.status AS user_status/);
  for (const field of ["i.description", "i.hourly_rate", "u.phone", "i.user_id"]) {
    assert.doesNotMatch(directory, new RegExp(field.replace(".", "\\.")));
  }
});

test("directory SQL remains linked to the active tenant and active resource links", () => {
  assert.equal((directory.match(/l\.organization_id = \?/g) || []).length, 2);
  assert.equal((directory.match(/l\.status = 'active'/g) || []).length, 2);
  assert.equal((directory.match(/\.tenant_id = l\.organization_id/g) || []).length, 2);
});

test("directory schema gate requires only user columns selected by the minimized projection", () => {
  assert.match(directory, /\["id", "first_name", "last_name", "email", "status"\]\.every\(column => userColumns\.includes\(column\)\)/);
  assert.doesNotMatch(directory, /"phone",\s*"status"/);
});
