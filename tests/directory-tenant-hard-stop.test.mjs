import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const paths = ["/api/clients", "/api/intervenants"];

for (const path of paths) {
  test(path + " reaches the authenticated tenant-scoped directory handler", async () => {
    let databaseTouched = false;
    const env = {
      DB: {
        prepare() {
          databaseTouched = true;
          throw new Error("An unauthenticated request must not query D1");
        }
      }
    };
    const response = await worker.fetch(new Request("https://api.example.test" + path), env);
    const body = await response.json();

    // The route must reach directoryList's authentication check. Its tenant
    // membership and resource-link isolation are covered by directory-tenant-scope.test.mjs.
    assert.equal(response.status, 401);
    assert.equal(body.error, "UNAUTHENTICATED");
    assert.equal(databaseTouched, false);
  });
}
