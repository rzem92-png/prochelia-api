import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import worker from "../src/index.js";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

test("backup failures return generic errors and persist no provider details", async () => {
  const executed = [];
  const db = {
    prepare(sql) {
      const statement = {
        values: [],
        bind(...values) {
          this.values = values;
          return this;
        },
        async first() {
          if (sql.includes("FROM sessions s")) {
            return {
              id: "manager-1",
              role: "gerante",
              email: "manager@example.test",
              first_name: "Test",
              last_name: "Manager",
              phone: null,
              status: "active",
              created_at: "2026-01-01",
              updated_at: "2026-01-01",
              session_id: "session-1"
            };
          }
          return null;
        },
        async all() {
          if (sql.includes("sqlite_master")) return { results: [{ name: "users" }] };
          if (sql.includes('SELECT * FROM "users"')) return { results: [{ id: "user-1" }] };
          return { results: [] };
        },
        async run() {
          executed.push({ sql, values: this.values });
          return { meta: { changes: 1 } };
        }
      };
      return statement;
    }
  };

  const secretDetail = "INTERNAL_PROVIDER_DETAIL_DO_NOT_LEAK";
  const request = new Request("https://example.test/api/system/backup/run", {
    method: "POST",
    headers: { cookie: "prochelia_session=test-session-token" }
  });
  const response = await worker.fetch(request, {
    DB: db,
    BACKUP_ENCRYPTION_KEY: "test-only-backup-key",
    BACKUP_BUCKET: {
      async put() {
        throw new Error(secretDetail);
      }
    }
  });

  assert.equal(response.status, 500);
  const responseText = await response.text();
  assert.equal(responseText, JSON.stringify({
    ok: false,
    error: "BACKUP_OPERATION_FAILED"
  }, null, 2));
  assert.doesNotMatch(responseText, /INTERNAL_PROVIDER_DETAIL_DO_NOT_LEAK/);

  const failedRun = executed.find((entry) => entry.sql.includes("UPDATE backup_runs SET status='FAILED'"));
  assert.ok(failedRun, "failed backup must be recorded");
  assert.equal(failedRun.values[2], "BACKUP_FAILED");
  assert.doesNotMatch(JSON.stringify(failedRun.values), /INTERNAL_PROVIDER_DETAIL_DO_NOT_LEAK/);
});

test("backup redaction reuses the shared hash helper and never logs error objects", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
  assert.equal(source.split("async function sha256Hex(").length - 1, 1);
  assert.equal(source.includes("console.error('NATIONAL_BACKUP_FAILED'"), false);
  assert.equal(source.includes("console.error('NATIONAL_CONTINUITY_FAILURE'"), false);
  assert.ok(source.includes("'BACKUP_FAILED'"));
});
