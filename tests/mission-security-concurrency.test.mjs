import test from "node:test";
import assert from "node:assert/strict";
import { recordMissionSecurityFailure } from "../src/index.js";

test("concurrent mission-code failures atomically persist attempts and lock at threshold", async () => {
  let failures = 0;
  let lockedUntil = null;
  let queue = Promise.resolve();
  const db = {
    prepare(sql) {
      let values = [];
      return {
        sql,
        bind(...args) { values = args; return this; },
        async first() {
          if (sql.includes("COUNT(*) AS total")) return { total: failures };
          throw new Error("Unexpected query in concurrency fixture");
        }
      };
    },
    batch(statements) {
      const run = queue.then(async () => {
        assert.equal(statements.length, 2);
        assert.match(statements[0].sql, /INSERT INTO mission_security_attempts/);
        assert.match(statements[1].sql, /UPDATE mission_security/);
        assert.match(statements[1].sql, /SELECT COUNT\(\*\) FROM mission_security_attempts/);
        failures += 1;
        if (failures >= 5 && !lockedUntil) lockedUntil = "locked";
        return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }];
      });
      queue = run.catch(() => {});
      return run;
    }
  };
  const env = { DB: db };
  const outcomes = await Promise.all(
    Array.from({ length: 12 }, (_, i) =>
      recordMissionSecurityFailure(env, "mission-1", "ARRIVAL", "provider-1", `device-${i}`)
    )
  );
  assert.equal(failures, 12);
  assert.ok(lockedUntil);
  assert.ok(outcomes.every((outcome) => outcome.locked));
  assert.ok(outcomes.every((outcome) => outcome.count >= 5));
});

test("mission-code failure helper rejects invalid context instead of writing", async () => {
  await assert.rejects(
    () => recordMissionSecurityFailure({ DB: {} }, "mission-1", "ARRIVAL", "provider-1", "device-1"),
    /MISSION_SECURITY_FAILURE_INPUT_INVALID/
  );
});
