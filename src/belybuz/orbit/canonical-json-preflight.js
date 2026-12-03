/** Prototype-safe deterministic JSON for cryptographic preflight fingerprints. */
const stringify = JSON.stringify;
const isArray = Array.isArray;
const objectPrototype = Object.prototype;
const arrayPrototype = Array.prototype;
const getPrototypeOf = Object.getPrototypeOf;
const getOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
const ownKeys = Reflect.ownKeys;
const hasOwn = Object.hasOwn;
const create = Object.create;
const defineProperty = Object.defineProperty;
const setPrototypeOf = Object.setPrototypeOf;
const isFiniteNumber = Number.isFinite;
const isSafeInteger = Number.isSafeInteger;
const toNumber = Number;
const toString = String;
const WeakSetConstructor = WeakSet;
const weakSetHas = WeakSet.prototype.has;
const weakSetAdd = WeakSet.prototype.add;
const weakSetDelete = WeakSet.prototype.delete;
const apply = Reflect.apply;

/** Canonical array-index check without mutable RegExp prototype dispatch. */
function isCanonicalArrayIndex(key, length) {
  if (typeof key !== "string" || key.length === 0) return false;
  if (key === "0") return length > 0;
  if (key[0] < "1" || key[0] > "9") return false;
  for (let index = 1; index < key.length; index++) {
    if (key[index] < "0" || key[index] > "9") return false;
  }
  const numeric = toNumber(key);
  return isSafeInteger(numeric) && numeric < length;
}

/**
 * Clone only JSON primitives, dense native arrays and plain data records.
 * Every returned container has a null prototype, so inherited toJSON hooks
 * cannot alter canonical bytes. Accessor properties and exotic objects fail closed.
 */
function copyCanonical(value, ancestors) {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!isFiniteNumber(value)) throw new TypeError("non-finite canonical number");
    return value;
  }
  if (typeof value !== "object") throw new TypeError("non-JSON canonical value");
  if (apply(weakSetHas, ancestors, [value])) throw new TypeError("cyclic canonical value");
  apply(weakSetAdd, ancestors, [value]);
  try {
    if (isArray(value)) {
      if (getPrototypeOf(value) !== arrayPrototype) throw new TypeError("non-native canonical array");
      const keys = ownKeys(value);
      const lengthDescriptor = getOwnPropertyDescriptor(value, "length");
      const length = lengthDescriptor?.value;
      if (!lengthDescriptor || !hasOwn(lengthDescriptor, "value") ||
          !isSafeInteger(length) || length < 0 || keys.length !== length + 1) {
        throw new TypeError("invalid canonical array shape");
      }
      let hasLength = false;
      for (let keyIndex = 0; keyIndex < keys.length; keyIndex++) {
        const key = keys[keyIndex];
        if (key === "length") { hasLength = true; continue; }
        if (!isCanonicalArrayIndex(key, length)) {
          throw new TypeError("unexpected canonical array key");
        }
      }
      if (!hasLength) throw new TypeError("invalid canonical array length key");
      const output = [];
      setPrototypeOf(output, null);
      for (let index = 0; index < length; index++) {
        const descriptor = getOwnPropertyDescriptor(value, toString(index));
        if (!descriptor || !hasOwn(descriptor, "value") || !descriptor.enumerable) {
          throw new TypeError("sparse or accessor canonical array");
        }
        defineProperty(output, toString(index), {
          value: copyCanonical(descriptor.value, ancestors),
          enumerable: true,
          writable: true,
          configurable: true
        });
      }
      return output;
    }

    const prototype = getPrototypeOf(value);
    if (prototype !== objectPrototype && prototype !== null) {
      throw new TypeError("non-plain canonical record");
    }
    const output = create(null);
    const keys = ownKeys(value);
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex++) {
      const key = keys[keyIndex];
      if (typeof key !== "string") throw new TypeError("symbol canonical key");
      const descriptor = getOwnPropertyDescriptor(value, key);
      if (!descriptor || !hasOwn(descriptor, "value") || !descriptor.enumerable) {
        throw new TypeError("accessor or hidden canonical property");
      }
      defineProperty(output, key, {
        value: copyCanonical(descriptor.value, ancestors),
        enumerable: true,
        writable: true,
        configurable: true
      });
    }
    return output;
  } finally {
    apply(weakSetDelete, ancestors, [value]);
  }
}

export function canonicalJson(value) {
  return stringify(copyCanonical(value, new WeakSetConstructor()));
}
