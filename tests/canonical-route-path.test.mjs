import test from "node:test";
import assert from "node:assert/strict";
import { normalizeCanonicalApiPath } from "../src/canonical-route-path.js";

test("canonical API paths collapse case, separators and dot segments",()=>{
  assert.equal(normalizeCanonicalApiPath("/API//cases/./approve"),"/api/cases/approve");
  assert.equal(normalizeCanonicalApiPath("/api/unsafe/../ops/dashboard"),"/api/ops/dashboard");
  assert.equal(normalizeCanonicalApiPath("/api/../../api/loyalty/update"),"/api/loyalty/update");
});

test("bounded decoding canonicalizes encoded and double-encoded route aliases",()=>{
  assert.equal(normalizeCanonicalApiPath("/api/%63ases/%61pprove"),"/api/cases/approve");
  assert.equal(normalizeCanonicalApiPath("/api/%252563ases"),"/api/cases");
  assert.equal(normalizeCanonicalApiPath("/api/loyalty%2fupdate"),"/api/loyalty/update");
});

test("malformed, over-encoded, backslash and NUL paths fail closed",()=>{
  for(const path of ["/api/%","/api/%2525252525252525252525252525252525252flogin","/api/%5cadmin","/api/%00admin"]){
    assert.equal(normalizeCanonicalApiPath(path),null,path);
  }
});

test("non-string and oversized paths fail closed before routing or hashing",()=>{
  assert.equal(normalizeCanonicalApiPath(null),null);
  assert.equal(normalizeCanonicalApiPath({pathname:"/api/auth/login"}),null);
  assert.equal(normalizeCanonicalApiPath("/"+"x".repeat(2048)),null);
});
