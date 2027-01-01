import { describe, it, expect } from "vitest";
import { rbEql, rbEqq, rbEqual } from "../lib/rb-equal.js";
import { Range } from "../lib/range.js";
import { defineModule, extend, include, rbObjIsKindOf } from "../lib/include.js";
import { ARRAY_METHOD_TABLE, aryDelete, aryIncludes } from "../lib/array.js";
import { cmp } from "../lib/comparable.js";
import { count, grep, isAny, isInclude } from "../lib/enumerable.js";
import { Lazy } from "../lib/enumerator.js";
import { Hash } from "../lib/hash.js";
import { rbFSend } from "../lib/object.js";
import { stringSuperclass } from "../lib/string/method-table.js";
import { Data, Struct } from "../lib/struct.js";
import { TypeError } from "../lib/type-error.js";

describe("rbEqual over a Hash after a plain-object module", () => {
  it("compares two plain-object Hashes by value once a module has been compared", () => {
    const mod = defineModule({});
    expect(rbEqual(mod, defineModule({}))).toBe(false);
    expect(rbEqual({ a: 1 }, { a: 1 })).toBe(true);
    expect(rbEqual({ a: 1 }, { a: 2 })).toBe(false);
  });
});

describe("rbEqual over the values a Ruby binary String stands in for", () => {
  it("compares Uint8Array byte strings by value", () => {
    expect(rbEqual(new Uint8Array([0x80, 0xde]), new Uint8Array([0x80, 0xde]))).toBe(true);
    expect(rbEqual(new Uint8Array([0x80, 0xde]), new Uint8Array([0x80, 0x01]))).toBe(false);
    expect(rbEqual(new Uint8Array([0x80]), new Uint8Array([0x80, 0xde]))).toBe(false);
    expect(rbEqual(new Uint8Array([]), new Uint8Array([]))).toBe(true);
    expect(rbEqual(new Uint8Array([0x80]), "")).toBe(false);
  });

  it("answers false for a byte string against a non-String, and asks a to_str responder", () => {
    class Bytes extends Uint8Array {
      equals(): boolean {
        throw new Error("not a byte string");
      }
    }
    const bytes = Bytes.from([0x62, 0x6f]);
    expect(rbEqual(bytes, { other: true })).toBe(false);
    expect(rbEqual(bytes, 5)).toBe(false);
    expect(rbEqual(bytes, new Uint8Array([0x62, 0x6f]))).toBe(true);
    const data = { toStr: () => bytes, equals: (other: unknown) => other === bytes };
    expect(rbEqual(bytes, data)).toBe(true);
    expect(rbEql(bytes, data)).toBe(false);
  });

  it("compares a String with a binary String only where both are 7-bit", () => {
    expect(rbEqual("1", new Uint8Array([0x31]))).toBe(true);
    expect(rbEqual(new Uint8Array([0x31]), "1")).toBe(true);
    expect(rbEqual("", new Uint8Array([]))).toBe(true);
    expect(rbEqual("12", new Uint8Array([0x31]))).toBe(false);
    expect(rbEqual("ƒée", new TextEncoder().encode("ƒée"))).toBe(false);
    expect(rbEqual("\u00c6", new Uint8Array([0xc6]))).toBe(false);
    expect(rbEql(new Uint8Array([0x31]), "1")).toBe(true);
  });

  it("compares two Temporal values by class and instant, never by their own equals", () => {
    const at = (tag: string, value: number, widened?: unknown) => ({
      [Symbol.toStringTag]: tag,
      value,
      ...(widened === undefined ? {} : { toPlainDateTime: () => widened }),
      constructor: {
        compare: (l: { value: number }, r: { value: number }) =>
          l.value < r.value ? -1 : l.value > r.value ? 1 : 0,
      },
      equals() {
        throw new TypeError("year is required");
      },
    });

    expect(rbEqual(at("Temporal.PlainDate", 1), at("Temporal.PlainDate", 1))).toBe(true);
    expect(rbEqual(at("Temporal.PlainDate", 1), at("Temporal.PlainDate", 2))).toBe(false);
    expect(rbEqual(at("Temporal.PlainDate", 1), at("Temporal.Instant", 1))).toBe(false);
    expect(rbEqual(at("Temporal.PlainDate", 1), { value: 1 })).toBe(false);
  });
});

describe("rbEqual over two operands of one kind", () => {
  it("answers eql? for NaN by its one identity, as rb_eql does", () => {
    expect(rbEql(NaN, NaN)).toBe(true);
    expect(rbEql([NaN], [NaN])).toBe(true);
    expect(rbEql(NaN, null)).toBe(false);
  });

  it("is false for two unequal primitives of one type", () => {
    expect(rbEqual("a", "b")).toBe(false);
    expect(rbEqual(1, 2)).toBe(false);
    expect(rbEqual(NaN, NaN)).toBe(false);
    expect(rbEqual(1n, 2n)).toBe(false);
    expect(rbEqual(true, false)).toBe(false);
  });

  it("is identity for instances of a class with no == of its own", () => {
    class Plain {}
    const plain = new Plain();
    expect(rbEqual(plain, plain)).toBe(true);
    expect(rbEqual(plain, new Plain())).toBe(false);
    expect(rbEqual(plain, "plain")).toBe(false);
  });

  it("asks an instance's own == and eql?, and compares a subclass of a core class by value", () => {
    class Same {
      equals(): boolean {
        return true;
      }
    }
    class Keyed {
      eql(other: unknown): boolean {
        return other instanceof Keyed;
      }
    }
    class List extends Array<number> {}
    expect(rbEqual(new Same(), new Same())).toBe(true);
    expect(rbEql(new Same(), new Same())).toBe(false);
    expect(rbEqual(new Keyed(), new Keyed())).toBe(true);
    expect(rbEqual(List.of(1, 2), List.of(1, 2))).toBe(true);
    expect(rbEqual(List.of(1, 2), List.of(1, 3))).toBe(false);
  });
});

describe("rbEqual over instances of one class that differ by an own tag", () => {
  it("compares a Temporal-tagged instance by value after an untagged one of its class", () => {
    class Stand {
      static compare(): number {
        return 0;
      }
    }
    const tagged = (): Stand =>
      Object.defineProperty(new Stand(), Symbol.toStringTag, { value: "Temporal.Instant" });
    expect(rbEqual(new Stand(), new Stand())).toBe(false);
    expect(rbEqual(tagged(), tagged())).toBe(true);
    expect(rbEqual(new Stand(), new Stand())).toBe(false);
  });
});

describe("rbEqual over the two JS seats of a Ruby Hash", () => {
  it("compares a Map against a plain object key for key", () => {
    expect(rbEqual(new Map([["a", 1]]), { a: 1 })).toBe(true);
    expect(rbEqual({ a: 1 }, new Map([["a", 1]]))).toBe(true);
    expect(rbEqual(new Map([["a", 1]]), new Map([["a", 2]]))).toBe(false);
    expect(rbEqual(new Map([["a", 1]]), { a: 1, b: 2 })).toBe(false);
    expect(rbEqual(new Map([[[1], "v"]]), new Map([[[1], "v"]]))).toBe(true);
  });

  it("recurses into nested values", () => {
    expect(rbEqual({ a: new Map([["b", [1n]]]) }, { a: { b: [1] } })).toBe(true);
  });

  it("compares the two JS seats of a Ruby Integer by value", () => {
    expect(rbEqual(1, 1n)).toBe(true);
    expect(rbEqual(1n, 1)).toBe(true);
    expect(rbEqual(2n, 1)).toBe(false);
    expect(rbEqual(1.5, 1n)).toBe(false);
    expect(rbEqual(1n, "1")).toBe(false);
  });
});

describe("rbEqual over a plain-object module", () => {
  it("answers identity for two never-included modules with equal members", () => {
    const greet = (): string => "hi";
    const a = defineModule({ greet });
    const b = defineModule({ greet });
    expect(rbEqual(a, b)).toBe(false);
    expect(rbEql(a, b)).toBe(false);
    expect(rbEqual(a, a)).toBe(true);
  });

  it("answers identity for object-literal modules marked by extend and include", () => {
    const greet = (): string => "hi";
    const a = { greet };
    const b = { greet };
    extend({}, a);
    include(class {}, b);
    expect(rbEqual(a, b)).toBe(false);
    expect(rbEql(a, b)).toBe(false);
    expect(rbObjIsKindOf(a, Hash)).toBe(false);
  });
});

describe("rbEql is rb_equal without the `==` arm", () => {
  class OnlyEquals {
    equals(): boolean {
      return true;
    }
  }

  it("answers identity for a class that defines == and no eql?", () => {
    expect(rbEqual(new OnlyEquals(), new OnlyEquals())).toBe(true);
    expect(rbEql(new OnlyEquals(), new OnlyEquals())).toBe(false);
  });

  it("shares every value-class arm with rb_equal", () => {
    expect(rbEql([1n, { a: [2] }], [1, new Map([["a", [2]]])])).toBe(true);
    expect(rbEql("x", "x")).toBe(true);
    expect(rbEql([1], [2])).toBe(false);
  });

  it("finds a Hash key by eql?, never by the key's ==", () => {
    const key = new OnlyEquals();
    expect(rbEqual(new Map([[key, 1]]), new Map([[key, 1]]))).toBe(true);
    expect(rbEqual(new Map([[key, 1]]), new Map([[new OnlyEquals(), 1]]))).toBe(false);
  });
});

describe("rbEqual between a String and a String subclass", () => {
  class Literal extends stringSuperclass("eql", "hash") {}

  it("compares contents in either order, as rb_str_equal does for two T_STRINGs", () => {
    expect(rbEqual("a", new Literal("a"))).toBe(true);
    expect(rbEqual(new Literal("a"), "a")).toBe(true);
    expect(rbEql("a", new Literal("a"))).toBe(true);
    expect(rbEqual("a", new Literal("b"))).toBe(false);
    expect(rbEqual(["a"], [new Literal("a")])).toBe(true);
    expect(rbEqual("a", { toString: () => "a" })).toBe(false);
  });
});

describe("rbEqual over a String subclass instance", () => {
  it("compares a String object with a primitive by content", () => {
    class Inquirer extends String {
      constructor(value: string) {
        super(value);
        return new Proxy(this, {
          get(target, prop, receiver) {
            if (Reflect.has(target, prop)) {
              const value = Reflect.get(target, prop, receiver);
              return typeof value === "function" ? value.bind(target) : value;
            }
            return () => {
              throw new Error(`undefined method '${String(prop)}'`);
            };
          },
        });
      }
    }
    expect(rbEqual("test", new Inquirer("test"))).toBe(true);
    expect(rbEqual(new Inquirer("test"), "test")).toBe(true);
    expect(rbEqual(new Inquirer("test"), new Inquirer("test"))).toBe(true);
    expect(rbEql("test", new Inquirer("test"))).toBe(true);
    expect(rbEqual(new Inquirer("test"), "development")).toBe(false);
    expect(rbEqual(new Inquirer("1"), 1)).toBe(false);
  });
});

describe("rbEqq, the === send", () => {
  it("dispatches to Range, Regexp, Set, Module, Proc and Kernel#===", () => {
    expect(rbEqq(new Range(1, 5), 3)).toBe(true);
    expect(rbEqq(new Range(1, 5), 6)).toBe(false);
    expect(rbEqq(/b/, "abc")).toBe(true);
    expect(rbEqq(/b/, 1)).toBe(false);
    expect(rbEqq(new Set([1, 2]), 2)).toBe(true);
    expect(rbEqq(Number, 3)).toBe(true);
    expect(rbEqq(Array, 3)).toBe(false);
    expect(rbEqq((x: unknown) => x === 2, 2)).toBe(true);
    expect(rbEqq((x: unknown) => (x === 2 ? 0 : null), 3)).toBe(false);
    expect(rbEqq((x: unknown) => (x === 2 ? 0 : null), 2)).toBe(true);
    expect(rbEqq([1, 2], [1, 2])).toBe(true);
    expect(
      rbEqq(function (x: unknown) {
        return x === 2;
      }, 2),
    ).toBe(true);
    class Point {}
    expect(rbEqq(Point, new Point())).toBe(true);
  });
});

describe("rbEqual of a Hash and a non-Hash", () => {
  it("answers false without reading the Hash's entries", () => {
    const hash = {
      get value(): never {
        throw new Error("read");
      },
    };
    expect(rbEqual(hash, new (class Other {})())).toBe(false);
  });

  it("Array#== asks a to_ary receiver to compare, as rb_ary_equal does", () => {
    const ary = {
      toAry: () => [1],
      equals(other: unknown) {
        return rbEqual([1], other);
      },
    };
    expect(rbEqual([1], ary)).toBe(true);
    expect(rbEqual([2], ary)).toBe(false);
    expect(rbEqual([1], {})).toBe(false);
    expect(rbEql([1], ary)).toBe(false);
  });

  it("Array#== raises rather than answer a to_ary receiver's promise", async () => {
    const relation = {
      toAry: () => [1],
      async equals(other: unknown) {
        return rbEqual([1], other);
      },
    };
    let error: unknown;
    try {
      rbEqual([1], relation);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(TypeError);
    await ((error as Error).cause as { join(): Promise<unknown> }).join();
  });
});

describe("rbEqual over an element whose equals is async", () => {
  const element = () => ({ __proto__: { equals: async () => false } });

  it("raises instead of reading the promise as true", () => {
    expect(() => rbEqual([element()], [1])).toThrow("== answered a promise for an Array element");
    expect(() => rbEqual({ a: element() }, { a: 1 })).toThrow(
      "== answered a promise for a Hash value",
    );
    const S = Struct.new("a");
    expect(() => rbEqual(new S(element()), new S(1))).toThrow(
      "== answered a promise for a Struct member",
    );
    const D = Data.define("a");
    expect(() => rbEqual(new D(element()), new D(1))).toThrow(
      "== answered a promise for a Data member",
    );
  });

  it("raises from an Array search instead of matching the promise", () => {
    const ary: unknown[] = [element()];
    const message = "== answered a promise for an Array element";
    expect(() => aryIncludes(ary, 1)).toThrow(message);
    expect(() => aryDelete(ary, 1)).toThrow(message);
    expect(ary).toHaveLength(1);
    expect(() => ARRAY_METHOD_TABLE.index(ary, 1)).toThrow(message);
    expect(() => ARRAY_METHOD_TABLE.rindex(ary, 1)).toThrow(message);
  });

  it("raises from an Enumerable search instead of matching the promise", () => {
    const message = "== answered a promise for an Enumerable element";
    expect(() => count([element()], 1)).toThrow(message);
    expect(() => isInclude([element()], 1)).toThrow(message);
  });

  it("raises from <=> instead of answering 0", () => {
    expect(() => cmp(element(), 1)).toThrow("== answered a promise for the receiver of <=>");
  });

  it("raises from a sent != instead of answering false", () => {
    expect(() => rbFSend(element(), "!=", 1)).toThrow(
      "== answered a promise for the receiver of !=",
    );
  });

  it("raises from Range#== instead of reading an endpoint's promise as true", () => {
    expect(() => new Range(element(), null).equals(new Range(1, null))).toThrow(
      "== answered a promise for the begin of a Range",
    );
    expect(() => new Range(null, element()).equals(new Range(null, 1))).toThrow(
      "== answered a promise for the end of a Range",
    );
  });

  it("answers true for Range#== on the same object before comparing its endpoints", () => {
    const range = new Range(NaN, null);
    expect(range.equals(range)).toBe(true);
    expect(range.equals(new Range(NaN, null))).toBe(false);
  });

  it("raises from each === walk instead of matching the promise", () => {
    const message = "== answered a promise for the receiver of ===";
    const lazy = () => new Lazy<unknown>([1], null, (y, v) => y.yield(v));
    expect(() => rbEqq(element(), 1)).toThrow(message);
    expect(() => grep([1], element())).toThrow(message);
    expect(() => isAny([1], element())).toThrow(message);
    expect(() => ARRAY_METHOD_TABLE.isAll([1], element())).toThrow(message);
    expect(() => lazy().grep(element()).toA()).toThrow(message);
    expect(() => lazy().grepV(element()).toA()).toThrow(message);
  });

  it("raises from a Hash value search instead of matching the promise", () => {
    const hash = new Hash<string, unknown>();
    hash.set("a", element());
    const message = "== answered a promise for a Hash value";
    expect(() => hash.hasValue(1)).toThrow(message);
    expect(() => hash.key(1)).toThrow(message);
    hash.set("a", "x");
    expect(() => hash.rassoc(element())).toThrow(message);
  });

  it("asks the argument of Hash#rassoc for its ==, not the stored value", () => {
    const anything = { __proto__: { equals: () => true } };
    const hash = new Hash<string, unknown>();
    hash.set("a", "x");
    expect(hash.rassoc(anything)).toEqual(["a", "x"]);
    hash.set("a", anything);
    expect(hash.rassoc("x")).toBeNull();
  });

  it("walks Array#rindex back from the new end when the array shrinks", () => {
    const ary: unknown[] = [1, 2, 3, 4, 5];
    const yielded: unknown[] = [];
    const block = (e: unknown) => {
      yielded.push(e);
      ary.length = 2;
      return false;
    };
    expect(ARRAY_METHOD_TABLE.rindex(ary, block)).toBeNull();
    expect(yielded).toEqual([5, 2, 1]);

    let compared = 0;
    const shrinking = {
      __proto__: {
        equals: () => {
          compared++;
          elements.length = 2;
          return false;
        },
      },
    };
    const elements: unknown[] = [shrinking, shrinking, shrinking, shrinking, shrinking];
    expect(ARRAY_METHOD_TABLE.rindex(elements, 9)).toBeNull();
    expect(compared).toBe(1);
  });
});
