import { describe, it, expect, vi } from "vitest";
import {
  extend,
  methodCacheSerial,
  rbObjClone,
  rbObjDup,
  rbObjIsKindOf,
  rbObjRespondTo,
  rbObjSingletonClass,
} from "../lib/index.js";

describe("copy protocol fast paths", () => {
  it("dups a plain-data object, unfrozen, through initializeDup", () => {
    const seen: unknown[] = [];
    class Point {
      x = 1;
      y = 2;
      initializeDup(orig: unknown) {
        seen.push(orig);
      }
    }
    const orig = Object.freeze(new Point());
    const dup = rbObjDup(orig);
    expect(dup).not.toBe(orig);
    expect(dup).toBeInstanceOf(Point);
    expect({ x: dup.x, y: dup.y }).toEqual({ x: 1, y: 2 });
    expect(Object.isFrozen(dup)).toBe(false);
    expect(seen).toEqual([orig]);
  });

  it("answers a boxed Float itself, as special_object_p does", () => {
    const float = new Number(4);

    expect(rbObjDup(float)).toBe(float);
    expect(rbObjClone(float)).toBe(float);
  });

  it("does not carry a singleton class through dup", () => {
    class Point {
      x = 1;
    }
    const orig = new Point();
    const singleton = rbObjSingletonClass(orig);
    const dup = rbObjDup(orig);
    expect(Object.getPrototypeOf(dup)).toBe(Point.prototype);
    expect(Object.getPrototypeOf(orig)).toBe(singleton.prototype);
  });

  it("falls back to initializeCopy when the hook name is not a function", () => {
    const seen: string[] = [];
    class Point {
      x = 1;
      initializeCopy() {
        seen.push("copy");
      }
    }
    (Point.prototype as unknown as Record<string, unknown>).initializeClone = 1;
    rbObjClone(new Point());
    expect(seen).toEqual(["copy"]);
  });
});

describe("copy protocol over a method_missing Proxy", () => {
  it("does not reach the Proxy's get trap when the hook is undefined", () => {
    const trapped: PropertyKey[] = [];
    class Forwarder {
      x = 1;
    }
    Object.setPrototypeOf(
      Forwarder.prototype,
      new Proxy(Object.create(Object.prototype), {
        get(target, prop, receiver) {
          if (prop in target) return Reflect.get(target, prop, receiver);
          if (typeof prop === "string") trapped.push(prop);
          return () => {
            throw new Error(`method_missing ${String(prop)}`);
          };
        },
      }),
    );
    expect(() => rbObjDup(new Forwarder())).not.toThrow();
    expect(() => rbObjClone(new Forwarder())).not.toThrow();
    expect(trapped).toEqual([]);
  });

  it("copies a non-enumerable own key with its attributes", () => {
    const obj = { a: 1 };
    Object.defineProperty(obj, "hidden", { value: 2, enumerable: false, writable: true });
    const copy = rbObjClone(obj);
    expect(Object.getOwnPropertyDescriptor(copy, "hidden")?.enumerable).toBe(false);
    expect((copy as unknown as { hidden: number }).hidden).toBe(2);
  });

  it("copies a symbol-keyed own property", () => {
    const key = Symbol("k");
    const copy = rbObjDup({ a: 1, [key]: 3 });
    expect(copy[key]).toBe(3);
    expect(copy.a).toBe(1);
  });

  it("copies an own accessor without invoking it", () => {
    let reads = 0;
    const obj = {
      get a() {
        reads++;
        return 1;
      },
    };
    const copy = rbObjClone(obj);
    expect(reads).toBe(0);
    expect(typeof Object.getOwnPropertyDescriptor(copy, "a")?.get).toBe("function");
  });

  it("skips an accessor-defined copy hook without calling its getter", () => {
    let reads = 0;
    class Host {
      x = 1;
      get initializeDup(): unknown {
        reads++;
        return () => {};
      }
    }
    const copy = rbObjDup(new Host());
    expect(reads).toBe(0);
    expect(copy.x).toBe(1);
  });

  it("copies an all-data object by assignment rather than through its descriptors", () => {
    const assigned: PropertyKey[] = [];
    const proto = new Proxy(
      {},
      {
        set(target, key, value, receiver) {
          assigned.push(key);
          return Reflect.set(target, key, value, receiver);
        },
      },
    );
    const obj = Object.assign(Object.create(proto) as Record<string, number>, {});
    Object.defineProperty(obj, "a", {
      value: 1,
      writable: true,
      enumerable: true,
      configurable: true,
    });
    Object.defineProperty(obj, "b", {
      value: 2,
      writable: true,
      enumerable: true,
      configurable: true,
    });
    assigned.length = 0;
    const descriptors = vi.spyOn(Object, "getOwnPropertyDescriptors");
    const copy = rbObjDup(obj);
    const descriptorCalls = descriptors.mock.calls.length;
    descriptors.mockRestore();
    expect(descriptorCalls).toBe(0);
    expect(assigned).toEqual([]);
    expect(Object.getPrototypeOf(copy)).toBe(proto);
    expect([copy.a, copy.b]).toEqual([1, 2]);
  });
});

describe("an extended instance", () => {
  class Point {
    x = 1;
  }
  const Named = {
    label() {
      return "named";
    },
  };

  it("is cloned with its modules, and keeps them apart from the original's", () => {
    const Tagged = {
      tag() {
        return "tagged";
      },
    };
    const orig = extend(new Point(), Named);
    const clone = extend(rbObjClone(orig), Tagged);

    expect(clone.x).toBe(1);
    expect(clone.label()).toBe("named");
    expect(Object.keys(clone)).toEqual(["x"]);
    expect(rbObjIsKindOf(clone, Named)).toBe(true);
    expect(rbObjIsKindOf(clone, Tagged)).toBe(true);
    expect(rbObjIsKindOf(orig, Tagged)).toBe(false);
    expect(rbObjRespondTo(orig, "tag")).toBe(false);
  });

  it("clears no method cache, and answers the module's methods", () => {
    const point = new Point();
    expect(rbObjRespondTo(point, "label")).toBe(false);

    const serial = methodCacheSerial;
    extend(point, Named);

    expect(methodCacheSerial).toBe(serial);
    expect(rbObjRespondTo(point, "label")).toBe(true);
    expect(rbObjRespondTo(new Point(), "label")).toBe(false);
  });

  it("clears the method cache when a class is extended", () => {
    const serial = methodCacheSerial;
    extend(class {}, Named);
    expect(methodCacheSerial).toBeGreaterThan(serial);
  });
});
