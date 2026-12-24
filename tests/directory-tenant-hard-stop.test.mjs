import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const paths = [
  ["/api/clients", "TENANT_SCOPED_CLIENT_DIRECTORY_READ_NOT_READY", "GET"],
  ["/api/intervenants", "TENANT_SCOPED_INTERVENANT_DIRECTORY_READ_NOT_READY", "GET"],
  ["/api/finance/dashboard", "TENANT_SCOPED_FINANCE_DASHBOARD_NOT_READY", "GET"],
  ["/api/finance/export", "TENANT_SCOPED_FINANCE_EXPORT_NOT_READY", "GET"],
  ["/api/finance/entry", "TENANT_SCOPED_FINANCE_ENTRY_NOT_READY", "POST"],
  ["/api/finance/problem", "TENANT_SCOPED_FINANCE_PROBLEM_CREATE_NOT_READY", "POST"],
  ["/api/finance/problem/resolve", "TENANT_SCOPED_FINANCE_PROBLEM_RESOLVE_NOT_READY", "POST"]
];

for (const [path, expectedError, method] of paths) {
  test(path + " fails closed until directory queries are organization-scoped", async () => {
    let databaseTouched = false;
    const env = {
      DB: {
        prepare() {
          databaseTouched = true;
          throw new Error("Directory hard-stop must run before any D1 query");
        }
      }
    };
    const response = await worker.fetch(new Request("https://api.example.test" + path, {
      method,
      headers: {
        cookie: "prochelia_session=fixture",
        "x-organization-id": "org-fixture"
      }
    }), env);
    const body = await response.json();

    assert.equal(response.status, 503);
    assert.equal(body.error, expectedError);
    assert.equal(body.read_enabled, false);
    assert.equal(body.write_enabled, false);
    assert.equal(databaseTouched, false);
  });
}
