import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
const helperStart = source.indexOf("function base64url(bytes) {");
const verifyStart = source.indexOf("async function verifyPassword(password, stored) {");
const verifyEnd = source.indexOf("\n}\n", verifyStart);
assert.notEqual(helperStart, -1);
assert.notEqual(verifyStart, -1);
assert.notEqual(verifyEnd, -1);
const helpers = source.slice(helperStart, verifyEnd + 3);
const verifyPassword = runInNewContext(`(() => { ${helpers}; return verifyPassword; })()`, {
  crypto: webcrypto,
  TextEncoder,
  Uint8Array,
  atob,
  btoa
});

function b64url(bytes) {
  return Buffer.from(bytes).toString("base64url");
}

async function encodedHash(password, salt, iterations = 100000) {
  const key = await webcrypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await webcrypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, key, 256);
  return `pbkdf2$${iterations}$${b64url(salt)}$${b64url(new Uint8Array(bits))}`;
}

test("rejects PBKDF2 hashes with undersized salt or derived key before KDF", async () => {
  const validSalt = b64url(new Uint8Array(16).fill(7));
  const shortHash = b64url(new Uint8Array(8).fill(3));
  assert.equal(await verifyPassword("correct horse", `pbkdf2$100000$AA$${shortHash}`), false);
  assert.equal(await verifyPassword("correct horse", `pbkdf2$100000$${validSalt}$${shortHash}`), false);
});

test("rejects non-canonical base64url and out-of-policy iteration counts", async () => {
  const salt = b64url(new Uint8Array(16).fill(9));
  const hash = b64url(new Uint8Array(32).fill(1));
  assert.equal(await verifyPassword("correct horse", `pbkdf2$100000$${salt}=$${hash}`), false);
  assert.equal(await verifyPassword("correct horse", `pbkdf2$99999$${salt}$${hash}`), false);
  assert.equal(await verifyPassword("correct horse", `pbkdf2$1000001$${salt}$${hash}`), false);
});

test("continues to verify the canonical existing PBKDF2-SHA256 format", async () => {
  const stored = await encodedHash("correct horse", new Uint8Array(16).fill(11));
  assert.equal(await verifyPassword("correct horse", stored), true);
  assert.equal(await verifyPassword("wrong horse", stored), false);
});
