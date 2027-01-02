import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ArgumentError } from "../lib/argument-error.js";
import { FrozenError } from "../lib/frozen-error.js";
import { Hash } from "../lib/hash.js";
import { defineModule, extend, rbDefineAllocFunc, constSet } from "../lib/include.js";
import { Marshal, rbMarshalDefineCompat } from "../lib/marshal.js";
import {
  rbCBasicObject,
  rbModName,
  rbObjIvarGet,
  rbObjIvarSet,
  rbObjSingletonClass,
  rbSetClassPathString,
  TopLevel,
} from "../lib/object.js";
import { Rational, ZeroDivisionError } from "../lib/rational.js";
import { Range } from "../lib/range.js";
import { NoMethodError } from "../lib/no-method-error.js";
import { RuntimeError } from "../lib/runtime-error.js";
import { Set as RbSet } from "../lib/set.js";
import { Struct } from "../lib/struct.js";
import { TypeError } from "../lib/type-error.js";
import { rbModRemoveConst } from "../lib/variable.js";
import { constDefined } from "../lib/include.js";

const fixtures = JSON.parse(
  readFileSync(new URL("./marshal.fixtures.json", import.meta.url), "utf8"),
) as Record<string, string>;

class Ary extends Array<unknown> {}
class Hsh extends Hash<unknown, unknown> {}

class Column {
  constructor(
    public name: string,
    public type: unknown,
  ) {}
}

class Shape {
  constructor(public kind: unknown) {}
}
const Geo = { name: "Geo", Shape } as { name: string; Shape: typeof Shape; Mark?: object };
rbSetClassPathString(Shape, Geo, "Shape");
const Kind = constSet(Geo, "Kind", {});
constSet(Geo, "Mark", {});
class Pair extends Struct.new("a", "b") {}
constSet(Geo, "Pair", Pair);
class Shadow extends Struct.new("a") {
  override get a(): unknown {
    return 99;
  }
}
constSet(Geo, "Shadow", Shadow);
const STRUCT = "0408533a0e47656f3a3a50616972073a066169063a06625b063a0678";
const EXTENDED =
  "0408653a0e47656f3a3a4b696e646f3a0f47656f3a3a5368617065063a0a406b696e643a0b636972636c65";
const unhex = (str: string): string =>
  str.replace(/../g, (byte) => String.fromCharCode(Number.parseInt(byte, 16)));

class Cache {
  declare version: unknown;
  declare columns: unknown;

  constructor(version: unknown, columns: unknown) {
    this.version = version;
    this.columns = columns;
  }

  marshalDump(): unknown[] {
    return [this.version, this.columns];
  }

  marshalLoad(array: unknown[]): void {
    [this.version, this.columns] = array;
  }
}

class Point {
  constructor(public x: unknown) {}
}
class PointCompat {}
rbDefineAllocFunc(Point, (klass) => new klass(0));
rbMarshalDefineCompat(
  Point,
  PointCompat,
  (point) => {
    const compat = new PointCompat();
    rbObjIvarSet(compat, "@v", point.x);
    return compat;
  },
  (point, compat) => {
    point.x = rbObjIvarGet(compat, "@v");
  },
);

function hash<H extends Hash<unknown, unknown>>(pairs: [unknown, unknown][], h: H): H {
  for (const [key, value] of pairs) h.set(key, value);
  return h;
}

const CONSTANTS: Record<string, unknown> = { Ary, Hsh, Column, Cache, Geo, Point };

beforeAll(() => {
  for (const [name, value] of Object.entries(CONSTANTS)) constSet(TopLevel, name, value);
});
afterAll(() => {
  for (const name of Object.keys(CONSTANTS)) {
    if (constDefined(Object, name, false)) rbModRemoveConst(Object, name);
  }
});

function bytes(name: string): string {
  return fixtures[name].replace(/../g, (byte) => String.fromCharCode(Number.parseInt(byte, 16)));
}

function hex(str: Uint8Array): string {
  return Array.from(str, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const shared = new Column("a", Symbol.for("string"));
const cycle: unknown[] = [];
cycle.push(cycle);
const cache = new Cache(1, new Map([["posts", [shared]]]));
const half = new Rational(1, 2);

const VALUES: Record<string, unknown> = {
  nil: null,
  fixnums: [0, 122, 123, 65536, 2 ** 30 - 1, -1, -123, -124, -257, -(2 ** 30)],
  "bigfixnums then link": [2 ** 30, -(2 ** 30) - 1, 2n ** 62n - 1n, "a", "a"],
  "bignums then link": [2n ** 62n, -(2n ** 70n), "a", "a"],
  floats: [
    new Number(1),
    new Number(100),
    1e-5,
    0.00015,
    -123456789.125,
    new Number(0),
    new Number(-0),
    1.5,
    new Number(1.5),
  ],
  "float inf, -inf, nan": [Infinity, -Infinity, NaN],
  "string utf-8": "héllo ☃",
  "symbols and strings": [
    Symbol.for("a"),
    "a",
    Symbol.for("a"),
    "a",
    Symbol.for("é"),
    Symbol.for("é"),
    true,
    false,
  ],
  array: [1, "a", undefined, [], {}],
  "array cycle": cycle,
  "array subclass": Ary.of(1),
  hash: hash(
    [
      ["a", 1],
      [Symbol.for("b"), [2]],
      [3, new Map()],
    ],
    new Hash(),
  ),
  "hash string keys": { a: 1, b: null },
  "hash constructor key": { constructor: 1 },
  "hash default": hash([["a", 1]], new Hash(5)),
  "hash default false": new Hash(false),
  "hash subclass": hash([["a", 1]], new Hsh()),
  "hash compare_by_identity": hash([[1, 2]], new Hash().compareByIdentity()),
  set: new RbSet([1, "a"]),
  "set compare_by_identity": new RbSet().compareByIdentity().add(shared),
  "class and module": [Column, Shape, Kind],
  "object nested path": new Shape(Symbol.for("circle")),
  "object link": [shared, shared],
  "user marshal": [cache, cache],
  rational: [half, half, new Rational(-3, 4), new Rational(2n ** 70n, 3)],
  exception: new RuntimeError("hi"),
  "no method error": new NoMethodError("undefined method x", "sizee"),
  "schema cache": [
    20240101000000,
    new Map([["posts", [new Column("id", Symbol.for("integer"))]]]),
    new Map(),
    new Map([["posts", "id"]]),
    new Map([["posts", true]]),
    new Map(),
  ],
};

const LOADED: Record<string, unknown> = {
  floats: [...(VALUES.floats as unknown[]).slice(0, 8), 1.5],
  "string binary": Uint8Array.of(0xc3, 0xa9, 0xff),
  "string us-ascii": "abc",
  "string shift_jis": "あ",
  array: [1, "a", null, [], new Hash()],
  hash: hash(
    [
      ["a", 1],
      [Symbol.for("b"), [2]],
      [3, new Hash()],
    ],
    new Hash(),
  ),
  "hash string keys": hash(
    [
      ["a", 1],
      ["b", null],
    ],
    new Hash(),
  ),
  "hash constructor key": hash([["constructor", 1]], new Hash()),
  "user marshal": Array(2).fill(new Cache(1, hash([["posts", [shared]]], new Hash()))),
  "schema cache": [
    20240101000000,
    hash([["posts", [new Column("id", Symbol.for("integer"))]]], new Hash()),
    new Hash(),
    hash([["posts", "id"]], new Hash()),
    hash([["posts", true]], new Hash()),
    new Hash(),
  ],
};

describe("Marshal.dump", () => {
  it("has a value for every fixture ruby dumped", () => {
    expect(Object.keys({ ...VALUES, ...LOADED }).sort()).toEqual(Object.keys(fixtures).sort());
  });

  it.each(Object.entries(VALUES))("dumps the bytes ruby dumped: %s", (name, value) => {
    expect(hex(Marshal.dump(value))).toBe(fixtures[name]);
  });

  it("raises TypeError for a value with no dump arm", () => {
    expect(() => Marshal.dump(() => {})).toThrow(
      new TypeError("no _dump_data is defined for class Proc"),
    );
    expect(() => Marshal.dump([new WeakSet()])).toThrow(
      new TypeError("no _dump_data is defined for class WeakSet"),
    );
    class Tagged {
      [Symbol.toStringTag] = "Tagged";
    }
    expect(() => Marshal.dump(new Tagged())).toThrow(
      new TypeError("no _dump_data is defined for class Tagged"),
    );
  });

  it("raises TypeError for an object with singleton methods or singleton ivars", () => {
    const methods = new Shape(Symbol.for("circle"));
    Object.assign(rbObjSingletonClass(methods).prototype, { area: () => 1 });
    const ivars = new Shape(Symbol.for("circle"));
    Object.assign(rbObjSingletonClass(ivars), { sides: 0 });
    const array = Ary.of(1);
    Object.assign(rbObjSingletonClass(array).prototype, { area: () => 1 });
    for (const obj of [methods, ivars, array]) {
      expect(() => Marshal.dump(obj)).toThrow(new TypeError("singleton can't be dumped"));
    }
  });

  it("dumps an object with an empty singleton class as its class, and an extended one under TYPE_EXTENDED", () => {
    const shape = new Shape(Symbol.for("circle"));
    rbObjSingletonClass(shape);
    expect(hex(Marshal.dump(shape))).toBe(fixtures["object nested path"]);

    const extended = new Shape(Symbol.for("circle"));
    extend(extended, Kind);
    expect(hex(Marshal.dump(extended))).toBe(
      "0408653a0e47656f3a3a4b696e646f3a0f47656f3a3a5368617065063a0a406b696e643a0b636972636c65",
    );

    const twice = new Shape(Symbol.for("circle"));
    extend(twice, Kind);
    extend(twice, Geo.Mark!);
    expect(hex(Marshal.dump(twice))).toBe(
      "0408653a0e47656f3a3a4d61726b653a0e47656f3a3a4b696e646f3a0f47656f3a3a5368617065063a0a406b696e643a0b636972636c65",
    );

    const anonymous = new Shape(Symbol.for("circle"));
    extend(anonymous, defineModule({}));
    expect(() => Marshal.dump(anonymous)).toThrow(TypeError);
    expect(() => Marshal.dump(anonymous)).toThrow(/^can't dump anonymous class #<Module:0x/);
  });

  it("dumps a Struct under TYPE_STRUCT, member by member", () => {
    expect(hex(Marshal.dump(new Pair(1, [Symbol.for("x")])))).toBe(STRUCT);
    expect(hex(Marshal.dump(new Shadow(1)))).toBe("0408533a1047656f3a3a536861646f77063a06616906");
  });

  it("dumps a core class under its path", () => {
    expect(hex(Marshal.dump([RbSet, Array, rbCBasicObject, Hash]))).toBe(
      "04085b096308536574630a4172726179631042617369634f626a656374630948617368",
    );
  });

  it("dumps marshal_dump's value without the singleton check", () => {
    const obj = new Cache(1, new Map([["posts", [shared]]]));
    Object.assign(rbObjSingletonClass(obj).prototype, { area: () => 1 });
    expect(hex(Marshal.dump([obj, obj]))).toBe(fixtures["user marshal"]);
  });

  it("dumps an object of a class with a compat entry as its dumper's, under its own class", () => {
    expect(hex(Marshal.dump(new Point(3)))).toBe(
      hex(Uint8Array.from("\x04\bo:\nPoint\x06:\x07@vi\x08", (c) => c.charCodeAt(0))),
    );
  });

  it("raises RuntimeError for a marshal_dump that returns an instance of the same class", () => {
    const obj = new Cache(1, null);
    obj.marshalDump = () => new Cache(2, null) as unknown as unknown[];
    expect(() => Marshal.dump(obj)).toThrow(
      new RuntimeError("Cache#marshal_dump returned same class instance"),
    );
  });

  it("raises TypeError for a Hash with a default proc", () => {
    expect(() => Marshal.dump(new Hash(() => 1))).toThrow(
      new TypeError("can't dump hash with default proc"),
    );
  });

  it("raises TypeError for an anonymous class and for an instance of one", () => {
    const klass = class {};
    Object.defineProperty(klass, "name", { value: "" });
    for (const obj of [klass, new klass()]) {
      expect(() => Marshal.dump(obj)).toThrow(TypeError);
      expect(() => Marshal.dump(obj)).toThrow(/^can't dump anonymous class #<Class:0x/);
    }
  });

  it("raises for an instance of a class its path does not reach", () => {
    class Unreachable {}
    expect(() => Marshal.dump(new Unreachable())).toThrow(
      new ArgumentError("undefined class/module Unreachable"),
    );
    const other = class {};
    constSet(TopLevel, "Unreachable", other);
    try {
      expect(() => Marshal.dump(new Unreachable())).toThrow(
        new TypeError("Unreachable can't be referred to"),
      );
    } finally {
      if (constDefined(Object, "Unreachable", false)) rbModRemoveConst(Object, "Unreachable");
    }
  });

  it("raises ArgumentError past the depth limit", () => {
    expect(Marshal.dump([[1]], 3)).toEqual(Marshal.dump([[1]]));
    expect(() => Marshal.dump([[1]], 2)).toThrow(new ArgumentError("exceed depth limit"));
  });

  it("raises RuntimeError for an Array modified during the dump", () => {
    const ary: unknown[] = [];
    ary.push(
      Object.defineProperty(new Column("id", Symbol.for("integer")), "name", {
        get: () => ary.push(1),
      }),
    );
    expect(() => Marshal.dump(ary)).toThrow(new RuntimeError("array modified during dump"));
  });

  it("raises TypeError for a length past 32 bits", () => {
    const ary = new Proxy([], { get: (t, k) => (k === "length" ? 2 ** 32 : Reflect.get(t, k)) });
    expect(() => Marshal.dump(ary)).toThrow(new TypeError("long too big to dump"));
  });
});

describe("Marshal.load", () => {
  it.each(Object.keys(fixtures))("loads the bytes ruby dumped: %s", (name) => {
    const expected = name in LOADED ? LOADED[name] : VALUES[name];
    expect(Marshal.load(bytes(name))).toEqual(expected);
  });

  it("loads a Float boxed when it is whole, and -0.0 apart from 0.0", () => {
    const floats = Marshal.load(bytes("floats")) as unknown[];
    expect(floats[0]).toBeInstanceOf(Number);
    expect(Object.is((floats[6] as number).valueOf(), -0)).toBe(true);
  });

  it("loads a Hash default", () => {
    const h = Marshal.load(bytes("hash default")) as Hash<string, number>;
    expect(h.default()).toBe(5);
    expect((Marshal.load(bytes("hash default false")) as Hash<string, boolean>).default()).toBe(
      false,
    );
  });

  it("loads TYPE_UCLASS as the subclass, and a compare_by_identity Hash", () => {
    const ary = Marshal.load(bytes("array subclass"));
    expect(ary).toBeInstanceOf(Ary);
    const hsh = Marshal.load(bytes("hash subclass")) as Hsh;
    expect(hsh).toBeInstanceOf(Hsh);
    expect(hsh.get("a")).toBe(1);
    const ident = Marshal.load(bytes("hash compare_by_identity")) as Hash<number, number>;
    expect(ident.constructor).toBe(Hash);
    expect(ident.isCompareByIdentity()).toBe(true);
  });

  it("loads a Set from its @hash, and a compare_by_identity one", () => {
    const set = Marshal.load(bytes("set")) as RbSet<unknown>;
    expect(set.constructor).toBe(RbSet);
    expect(set.isCompareByIdentity()).toBe(false);
    expect(set.size).toBe(2);
    expect([...set]).toEqual([1, "a"]);
    expect(hex(Marshal.dump(set))).toBe(fixtures.set);
    const ident = Marshal.load(bytes("set compare_by_identity")) as RbSet<Column>;
    expect(ident.isCompareByIdentity()).toBe(true);
    const [column] = [...ident];
    expect(column).toEqual(shared);
    expect(ident.has(column)).toBe(true);
    expect(ident.has(new Column("a", Symbol.for("string")))).toBe(false);
    expect(hex(Marshal.dump(ident))).toBe(fixtures["set compare_by_identity"]);
  });

  it("loads an Array that holds itself, and a linked object as the same object", () => {
    const loaded = Marshal.load(bytes("array cycle")) as unknown[];
    expect(loaded[0]).toBe(loaded);
    const [a, b] = Marshal.load(bytes("object link")) as [Column, Column];
    expect(b).toBe(a);
  });

  it("loads TYPE_USRMARSHAL through marshal_load without running the constructor, linked as one object", () => {
    const [a, b] = Marshal.load(bytes("user marshal")) as Cache[];
    expect(a).toBeInstanceOf(Cache);
    expect(b).toBe(a);
    expect(a.version).toBe(1);
  });

  it("hands TYPE_USERDEF's _load the encoding-tagged String a _dump answered", () => {
    class Code {
      static _load(data: typeof String.prototype): string {
        return data.valueOf();
      }
    }
    constSet(TopLevel, "Code", Code);
    expect(Marshal.load("\x04\bIu:\tCode\x07US\x06:\x06ET")).toBe("US");
  });

  it("raises TypeError for a TYPE_USRMARSHAL class with no marshal_load", () => {
    expect(() => Marshal.load("\x04\bU:\vColumn0")).toThrow(
      new TypeError("instance of Column needs to have method `marshal_load'"),
    );
  });

  it("loads a Rational through its compat class, linked as one frozen object", () => {
    const [a, b, c, d] = Marshal.load(bytes("rational")) as Rational[];
    expect(a).toBeInstanceOf(Rational);
    expect(b).toBe(a);
    expect(Object.isFrozen(a)).toBe(true);
    expect([a.inspect(), c.inspect(), d.inspect()]).toEqual([
      "(1/2)",
      "(-3/4)",
      "(1180591620717411303424/3)",
    ]);
  });

  it("loads a Range through range_loader, frozen", () => {
    const r = Marshal.load("\x04\bo:\nRange\b:\texclT:\nbegini\x06:\bendi\n") as Range<number>;
    expect(r).toBeInstanceOf(Range);
    expect([r.begin, r.end, r.excludeEnd]).toEqual([1, 5, true]);
    expect(Object.isFrozen(r)).toBe(true);
  });

  it("round-trips a Range through range_dumper", () => {
    const dumped = Marshal.dump(new Range(1, 5, true));
    expect(hex(dumped)).toBe(
      "04086f3a0a52616e6765083a096578636c543a0a626567696e69063a08656e64690a",
    );
    const r = Marshal.load(dumped) as Range<number>;
    expect([r.begin, r.end, r.excludeEnd]).toEqual([1, 5, true]);
  });

  it("paths the compat class under Rational", () => {
    expect(rbModName(Rational.compatible)).toBe("Rational::compatible");
  });

  it("loads a Rational canonical and not reduced", () => {
    const load = (s: string) => (Marshal.load(s) as Rational).inspect();
    expect(load("\x04\bU:\rRational[\x07i\x06i\xfa")).toBe("(-1/1)");
    expect(load("\x04\bU:\rRational[\x07i\x09i\x0b")).toBe("(4/6)");
  });

  it("loads a TYPE_OBJECT of a class with a compat entry through its loader", () => {
    const r = Marshal.load(
      "\x04\bo:\rRational\x07:\x0f@numeratori\x06:\x11@denominatori\x07",
    ) as Rational;
    expect(r).toBeInstanceOf(Rational);
    expect(r.inspect()).toBe("(1/2)");
    const [point, link] = Marshal.load("\x04\b[\x07o:\nPoint\x06:\x07@vi\x08@\x06") as Point[];
    expect(point).toBeInstanceOf(Point);
    expect(point.x).toBe(3);
    expect(link).toBe(point);
  });

  it("raises for a marshalled Rational that is not a pair of Integers", () => {
    expect(() => Marshal.load("\x04\bU:\rRational[\x06i\x06")).toThrow(
      new ArgumentError("marshaled rational must have an array whose length is 2 but 1"),
    );
    expect(() => Marshal.load("\x04\bU:\rRational[\x07i\x06f\x061")).toThrow(
      new TypeError("not an integer"),
    );
    expect(() => Marshal.load("\x04\bU:\rRational[\x07U:\rRational[\x07i\x06i\x07i\x06")).toThrow(
      new TypeError("not an integer"),
    );
    expect(() => Marshal.load("\x04\bU:\rRational[\x07i\x06i\x00")).toThrow(
      new ZeroDivisionError("divided by 0"),
    );
    expect(() => Marshal.load("\x04\bU:\rRational0")).toThrow(
      new TypeError("wrong argument type nil (expected Array)"),
    );
  });

  it("raises TypeError defining a compat entry for a class with no allocator", () => {
    expect(() =>
      rbMarshalDefineCompat(
        Column,
        PointCompat,
        (c) => c,
        () => null,
      ),
    ).toThrow(new TypeError("no allocator"));
  });

  it("loads TYPE_EXTENDED as the object extended with the module", () => {
    const shape = Marshal.load(unhex(EXTENDED)) as Shape;
    expect(shape).toBeInstanceOf(Shape);
    expect(shape.kind).toBe(Symbol.for("circle"));
    expect(hex(Marshal.dump(shape))).toBe(EXTENDED);
    expect(Marshal.load("\x04\be:\x0bColumno:\x0bColumn\x00")).toBeInstanceOf(Column);
    expect(() => Marshal.load("\x04\be:\x0bColumno:\x0fGeo::Shape\x00")).toThrow(
      new ArgumentError("prepended class Column differs from class Geo::Shape"),
    );
  });

  it("loads TYPE_STRUCT through rb_struct_initialize, and checks its members", () => {
    const pair = Marshal.load(unhex(STRUCT)) as Pair;
    expect(pair).toBeInstanceOf(Pair);
    expect([pair.a, pair.b]).toEqual([1, [Symbol.for("x")]]);
    expect(() => Marshal.load("\x04\bS:\x0eGeo::Pair\x06:\x06ai\x06")).toThrow(
      new TypeError("struct Geo::Pair not compatible (struct size differs)"),
    );
    expect(() => Marshal.load("\x04\bS:\x0eGeo::Pair\x07:\x06ai\x06:\x06ci\x06")).toThrow(
      new TypeError("struct Geo::Pair not compatible (:c for :b)"),
    );
    expect(() => Marshal.load("\x04\bS:\x0bColumn\x00")).toThrow(
      new TypeError("class Column not a struct"),
    );
  });

  it("loads a Class and a Module as the constants their paths name", () => {
    const [column, shape, kind] = Marshal.load(bytes("class and module")) as unknown[];
    expect([column === Column, shape === Shape, kind === Kind]).toEqual([true, true, true]);
    expect(() => Marshal.load("\x04\bIc\x0bColumn\x06:\x08foo0")).toThrow(
      new TypeError("can't override instance variable of class `Column'"),
    );
  });

  it("leaves a linked String's entry alone under TYPE_IVAR, and reads the K ivar of a Hash only", () => {
    expect(() => Marshal.load('\x04\b[\x08"\x07\xc3\xa9I@\x06\x06:\x06ET@\x07')).toThrow(
      new ArgumentError("dump format error (unlinked)"),
    );
    expect(Marshal.load("\x04\bI{\x00\x06:\x06KT")).toEqual(new Hash());
    expect(() => Marshal.load("\x04\bI[\x00\x06:\x06KT")).toThrow(
      new ArgumentError("ruby2_keywords flag is given but [] is not a Hash"),
    );
    expect(() => Marshal.load('\x04\bI"\x00\x06:\x0dencodingi\x06')).toThrow(TypeError);
    expect(() => Marshal.load('\x04\bI"\x06a\x07:\x06ET:\x07@xi\x06')).toThrow(FrozenError);
  });

  it("loads a plain object dumped with markPlainObjects back as a plain object", () => {
    const loaded = Marshal.load(
      Marshal.dump(
        [{ a: 1, b: { c: 2 } }, hash([["a", 1]], new Hash()), new Map([["a", 1]])],
        -1,
        true,
      ),
    ) as unknown[];
    expect(loaded[0]).toEqual({ a: 1, b: { c: 2 } });
    expect(loaded[0]).not.toBeInstanceOf(Map);
    expect((loaded[0] as { b: object }).b).not.toBeInstanceOf(Map);
    expect(loaded[1]).toBeInstanceOf(Hash);
    expect(loaded[2]).toBeInstanceOf(Hash);
    expect(Marshal.load(Marshal.dump({ a: 1 }))).toBeInstanceOf(Hash);
  });

  it("loads a marked plain object reached again through a nested value as one Hash", () => {
    const h: Record<string, unknown> = {};
    h.a = [h];
    const loaded = Marshal.load(Marshal.dump(h, -1, true)) as Hash<string, unknown>;
    expect(loaded).toBeInstanceOf(Hash);
    expect((loaded.get("a") as unknown[])[0]).toBe(loaded);
  });

  it("loads what Marshal.dump dumped", () => {
    for (const [name, value] of Object.entries(VALUES)) {
      expect(Marshal.load(Marshal.dump(value))).toEqual(name in LOADED ? LOADED[name] : value);
    }
  });

  it("raises TypeError for an incompatible format version and for a source that is not a String", () => {
    expect(() => Marshal.load("\x04\x09i\x00")).toThrow(
      new TypeError(
        "incompatible marshal file format (can't be read)\n\tformat version 4.8 required; 4.9 given",
      ),
    );
    expect(() => Marshal.load("\x03\x00i\x00")).toThrow(TypeError);
    expect(Marshal.load("\x04\x07i\x06")).toBe(1);
    expect(() => Marshal.load(1)).toThrow(new TypeError("instance of IO needed"));
  });

  it("raises ArgumentError for malformed data", () => {
    expect(() => Marshal.load("\x04\b")).toThrow(new ArgumentError("marshal data too short"));
    expect(() => Marshal.load('\x04\b"\x0aabc')).toThrow(
      new ArgumentError("marshal data too short"),
    );
    expect(() => Marshal.load("\x04\b@\x00")).toThrow(
      new ArgumentError("dump format error (unlinked)"),
    );
    expect(() => Marshal.load("\x04\b;\x00")).toThrow(new ArgumentError("bad symbol"));
    expect(() => Marshal.load("\x04\bZ")).toThrow(new ArgumentError("dump format error(0x5a)"));
    expect(() => Marshal.load('\x04\bo"\x00\x00')).toThrow(
      new ArgumentError("dump format error for symbol(0x22)"),
    );
    expect(() => Marshal.load("\x04\bI;\x00")).toThrow(new ArgumentError("bad symbol"));
    expect(() => Marshal.load("\x04\bo:\x09Hash\x00")).toThrow(
      new ArgumentError("dump format error"),
    );
  });

  it("raises ArgumentError for a path that does not resolve to a class or a module", () => {
    expect(() => Marshal.load("\x04\bo:\x0dFoo::Bar\x00")).toThrow(
      new ArgumentError("undefined class/module Foo::"),
    );
    expect(() => Marshal.load("\x04\bo:\x08Geo\x00")).toThrow(
      new ArgumentError("Geo does not refer to class"),
    );
    expect(() => Marshal.load("\x04\bc\x0eGeo::Kind")).toThrow(
      new ArgumentError("Geo::Kind does not refer to class"),
    );
    expect(() => Marshal.load("\x04\bm\x0bColumn")).toThrow(
      new ArgumentError("Column does not refer to module"),
    );
  });

  it("raises ArgumentError for a TYPE_UCLASS over a value of another type", () => {
    for (const data of ["\x04\bC:\x08Ary{\x00", "\x04\bC:\x08Aryi\x06", "\x04\bC:\x08Aryf\x061"]) {
      expect(() => Marshal.load(data)).toThrow(new ArgumentError("dump format error (user class)"));
    }
  });

  it("dumps a JS Set as a Ruby Set", () => {
    const set = new Set(["a", "b"]);
    expect(Marshal.dump(set)).toEqual(Marshal.dump(new RbSet(["a", "b"])));
    const [first, second] = Marshal.load(Marshal.dump([set, set])) as RbSet<string>[];
    expect(first).toBeInstanceOf(RbSet);
    expect([...first]).toEqual(["a", "b"]);
    expect(second).toBe(first);
  });
});

describe("Marshal.dump of a plain-object Hash behind a Proxy", () => {
  it("reads the class from the prototype, not from a key", () => {
    const target = { a: 1 };
    const proxy = new Proxy(target, {
      get: (object, key) => (key in object ? Reflect.get(object, key) : { type: "value" }),
    });
    expect(Marshal.dump(proxy)).toEqual(Marshal.dump(target));
  });
});
