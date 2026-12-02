import test from "node:test";
import assert from "node:assert/strict";
import { canonicalJson } from "../src/belybuz/orbit/canonical-json-preflight.js";

function arrayWithHoleAndExtraKey(key) {
  const value = ["first", "second"];
  delete value[0];
  Object.defineProperty(value, key, {
    value: "must-not-be-silently-dropped",
    enumerable: true,
    configurable: true
  });
  return value;
}

test("canonical JSON serializes dense plain JSON values with preserved own-key order", () => {
  assert.equal(
    canonicalJson({ z: [1, "two", null], a: true }),
    '{"z":[1,"two",null],"a":true}'
  );
});

test("canonical JSON rejects non-index array properties even when the array has a hole", () => {
  assert.throws(() => canonicalJson(arrayWithHoleAndExtraKey("unexpected")), {
    name: "TypeError",
    message: "unexpected canonical array key"
  });
});

test("array-key validation does not dispatch through mutable RegExp.prototype.test", () => {
  const original = RegExp.prototype.test;
  try {
    RegExp.prototype.test = function hostileRegExpHook() {
      throw new Error("hostile RegExp.prototype.test invoked");
    };
    assert.throws(() => canonicalJson(arrayWithHoleAndExtraKey("unexpected")), {
      name: "TypeError",
      message: "unexpected canonical array key"
    });
  } finally {
    RegExp.prototype.test = original;
  }
});

test("canonical array indices reject leading zeros, signs and out-of-range keys", () => {
  for (const key of ["01", "-1", "+1", "1.0", "1e0", "4294967295"]) {
    assert.throws(() => canonicalJson(arrayWithHoleAndExtraKey(key)), TypeError, key);
  }
});
