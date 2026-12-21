import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { verifyBackupObject } from "../src/index.js";

const payload = "encrypted-backup-payload";
const checksum = createHash("sha256").update(payload, "utf8").digest("hex");
const bytes = Buffer.byteLength(payload);

function bucketFixture({ head = { size: bytes }, body = payload } = {}) {
  const calls = [];
  return {
    calls,
    async head(key) { calls.push(["head", key]); return head; },
    async get(key) {
      calls.push(["get", key]);
      return body === null ? null : { async text() { return body; } };
    }
  };
}

test("R2 verifier accepts an object only after HEAD, GET, byte-size and SHA-256 checks", async () => {
  const bucket = bucketFixture();
  assert.equal(await verifyBackupObject(bucket, "backup.enc", bytes, checksum), true);
  assert.deepEqual(bucket.calls, [["head", "backup.enc"], ["get", "backup.enc"]]);
});

test("R2 verifier rejects an object missing after PUT", async () => {
  await assert.rejects(
    verifyBackupObject(bucketFixture({ head: null }), "backup.enc", bytes, checksum),
    /R2_OBJECT_MISSING_AFTER_PUT/
  );
});

test("R2 verifier rejects HEAD size mismatch before downloading", async () => {
  const bucket = bucketFixture({ head: { size: bytes + 1 } });
  await assert.rejects(
    verifyBackupObject(bucket, "backup.enc", bytes, checksum),
    /R2_OBJECT_SIZE_MISMATCH/
  );
  assert.deepEqual(bucket.calls, [["head", "backup.enc"]]);
});

test("R2 verifier rejects an object that cannot be read after HEAD", async () => {
  await assert.rejects(
    verifyBackupObject(bucketFixture({ body: null }), "backup.enc", bytes, checksum),
    /R2_OBJECT_UNREADABLE_AFTER_PUT/
  );
});

test("R2 verifier rejects downloaded byte-size mismatch", async () => {
  const bucket = bucketFixture({ body: payload + "x" });
  await assert.rejects(
    verifyBackupObject(bucket, "backup.enc", bytes, checksum),
    /R2_OBJECT_READ_SIZE_MISMATCH/
  );
});

test("R2 verifier rejects checksum mismatch", async () => {
  const bucket = bucketFixture({ body: payload.slice(0, -1) + "X" });
  await assert.rejects(
    verifyBackupObject(bucket, "backup.enc", bytes, checksum),
    /R2_OBJECT_CHECKSUM_MISMATCH/
  );
});
