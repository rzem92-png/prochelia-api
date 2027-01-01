import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const paths = ["/api/clients", "/api/intervenants"];

for (const path of paths) {
  test(path + " reaches authentication instead of the obsolete tenant hard-stop", async () => {
    let databaseTouched = false;
    const env = {
      DB: {
        prepare() {
          databaseTouched = true;
          throw new Error("Unauthenticated directory requests must stop before D1 access");
        }
      }
    };
    const response = await worker.fetch(new Request("https://api.example.test" + path), env);
    const body = await response.json();

    assert.equal(response.status, 401);
    assert.equal(body.error, "UNAUTHENTICATED");
    assert.equal(databaseTouched, false);
  });
}
