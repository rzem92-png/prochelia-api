import test from "node:test";
import assert from "node:assert/strict";
import { assessPreviewBackupBucket } from "../src/belybuz/nexus-supra-evidence.js";

const requiredName = "belybuz-preview-backups-eu";

test("a bucket name containing eu is not proof of EU jurisdiction", () => {
  const result = assessPreviewBackupBucket(
    [{ name: requiredName, jurisdiction: "default", location: "WEUR" }],
    []
  );
  assert.deepEqual(result, { status: "WRONG_JURISDICTION", jurisdiction: "default" });
});

test("only the exact bucket returned by the EU-scoped inventory satisfies the gate", () => {
  const result = assessPreviewBackupBucket(
    [{ name: requiredName, jurisdiction: "default" }],
    [{ name: requiredName, jurisdiction: "eu" }]
  );
  assert.deepEqual(result, { status: "READY", jurisdiction: "eu" });
});

test("a similarly named bucket never satisfies the EU bucket gate", () => {
  const result = assessPreviewBackupBucket(
    [{ name: "prochelia-preview-backups-eu-locked", jurisdiction: "default" }],
    [{ name: "prochelia-preview-backups-eu-locked", jurisdiction: "eu" }]
  );
  assert.deepEqual(result, { status: "MISSING", jurisdiction: null });
});

test("missing or malformed jurisdiction inventories fail closed", () => {
  assert.deepEqual(assessPreviewBackupBucket(undefined, undefined), {
    status: "MISSING",
    jurisdiction: null
  });
  assert.deepEqual(assessPreviewBackupBucket(
    [{ name: requiredName, jurisdiction: "default" }],
    null
  ), { status: "WRONG_JURISDICTION", jurisdiction: "default" });
});
