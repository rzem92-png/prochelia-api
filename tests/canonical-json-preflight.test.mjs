import test from "node:test";
import assert from "node:assert/strict";
import { canonicalJson } from "../src/belybuz/orbit/canonical-json-preflight.js";

test("canonical JSON serializes dense plain JSON values deterministically", () => {
  assert.equal(
    canonicalJson({ z: [1, "two", null], a: true }),
    '{"z":[1,"two",null],"a":true}'
  );
});

test("canonical JSON rejects non-index array properties", () => {
  const value = ["safe"];
  Object.defineProperty(value, "unexpected", {
    value: "must-not-be-silently-dropped",
    enumerable: true
  });
  assert.throws(() => canonicalJson(value), {
    name: "TypeError",
    message: "unexpected canonical array key"
  });
});

test("array-key validation does not dispatch through mutable RegExp.prototype.test", () => {
  const original = RegExp.prototype.test;
  const value = ["safe"];
  Object.defineProperty(value, "unexpected", {
    value: "must-not-be-silently-dropped",
    enumerable: true
  });
  try {
    RegExp.prototype.test = function hostileRegExpHook() {
      throw new Error("hostile RegExp.prototype.test invoked");
    };
    assert.throws(() => canonicalJson(value), {
      name: "TypeError",
      message: "unexpected canonical array key"
    });
  } finally {
    RegExp.prototype.test = original;
  }
});

test("canonical array indices reject leading zeros, signs and out-of-range keys", () => {
  for (const key of ["01", "-1", "+1", "1.0", "1e0", "4294967295"]) {
    const value = ["first", "second"];
    Object.defineProperty(value, key, {
      value: "extra",
      enumerable: true,
      configurable: true
    });
    assert.throws(() => canonicalJson(value), TypeError, key);
  }
});
