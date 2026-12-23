import { describe, it, expect, vi } from "vitest";
import { rbObjDup, rbObjClone, rbObjSingletonClass } from "../lib/index.js";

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

  it("copies a plain Array without reading its descriptors", () => {
    const array = Array.from({ length: 60 }, (_, i) => `tag${i}`);
    const descriptors = vi.spyOn(Object, "getOwnPropertyDescriptors");
    const copies = [rbObjDup(array), rbObjClone(array), rbObjDup([]), rbObjDup([undefined])];
    const descriptorCalls = descriptors.mock.calls.length;
    descriptors.mockRestore();
    expect(descriptorCalls).toBe(0);
    expect(copies).toEqual([array, array, [], [undefined]]);
    expect(copies[0]).not.toBe(array);
  });

  it("copies an Array's own properties, holes, accessors and class", () => {
    const named = Object.assign(["a", "b"], { ivar: 1 });
    expect(rbObjDup(named).ivar).toBe(1);

    const hidden = Object.defineProperty(["a"], "hidden", { value: 2, enumerable: false });
    expect(Object.getOwnPropertyDescriptor(rbObjClone(hidden), "hidden")).toMatchObject({
      value: 2,
      enumerable: false,
    });

    const holed = ["a", "b", "c"];
    delete holed[1];
    expect(1 in rbObjDup(holed)).toBe(false);
    expect(1 in rbObjDup(Object.assign(holed, { ivar: 1 }))).toBe(false);

    let reads = 0;
    const accessor = Object.defineProperty(["a"], 0, { get: () => ++reads, enumerable: true });
    const copy = rbObjDup(accessor);
    expect(reads).toBe(0);
    expect(typeof Object.getOwnPropertyDescriptor(copy, 0)?.get).toBe("function");

    class List extends Array<string> {}
    expect(rbObjDup(List.of("a", "b"))).toBeInstanceOf(List);
  });

  it("thaws a frozen Array in dup and keeps it frozen in clone", () => {
    const frozen = Object.freeze(["a", "b"]) as string[];
    const dup = rbObjDup(frozen);
    dup.push("c");
    dup[0] = "z";
    expect(dup).toEqual(["z", "b", "c"]);
    expect(Object.isFrozen(rbObjClone(frozen))).toBe(true);
  });

  it("keeps a sealed Array's elements unconfigurable in clone", () => {
    const sealed = Object.seal(["a"]);
    expect(Object.getOwnPropertyDescriptor(rbObjClone(sealed), 0)?.configurable).toBe(false);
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
