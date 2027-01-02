import { describe, it, expect, expectTypeOf } from "vitest";
import { nameErrMesgReceiver } from "../lib/object.js";
import { classModule } from "../lib/class-module.js";
import {
  defineModule,
  rbCModule,
  rbCallSuper,
  rbClassNewInstance,
  rbClearMethodCache,
  prepend,
} from "../lib/include.js";
import {
  rbCArray,
  rbCRegexp,
  rbCBasicObject,
  rbCFalseClass,
  rbCFloat,
  rbCInteger,
  rbCNilClass,
  rbCString,
  rbCSymbol,
  rbCTrueClass,
  rbCClass,
  rbCProc,
  rbObjClass,
  rbClassOf,
  rbObjSingletonClass,
  rbClassAttachedObject,
  rbCDate,
  rbCDateTime,
  rbCNumeric,
  rbCTime,
  rbClassSuperclass,
  basicObjRespondTo,
  objRespondToMissing,
  rbInspect as inspect,
  rbObjInspect,
  rbObjId,
  rbObjAsString as toS,
  rbObjRespondTo,
  CLASS_METHOD_TABLE,
  OBJECT_METHOD_TABLE,
  rbFSend,
  rbCheckFuncall,
  rbProcCall,
  ENUMERABLE_METHOD_TABLE,
  rbModAttrReader,
  rbModAttrWriter,
  rbModDefineMethod,
  rbModMethodDefined,
  rbModUndefMethod,
  toS as toSSend,
  toSym,
  isNil,
  rbDeclareIvar,
  rbObjInstanceVariables,
  rbObjIvarGet,
  rbObjIvarSet,
  rbObjRemoveInstanceVariable,
  rbModName,
  rbModToS,
  rbObjClassname,
  rbObjIsProc,
  rbSetClassPathString,
  TEMPORAL_METHOD_TABLE,
  rbModRemoveMethod,
} from "../lib/object.js";
import {
  Kernel,
  include,
  methodOwner,
  rbClassInheritedP,
  rbModAncestors,
  rbModInstanceMethod,
  rbObjIsKindOf,
} from "../lib/include.js";
import { BigDecimal } from "../lib/big-decimal.js";
import { Hash } from "../lib/hash.js";
import { Set as RbSet } from "../lib/set.js";
import { Complex } from "../lib/complex.js";
import { rbDbl2num } from "../lib/numeric.js";
import { Rational } from "../lib/rational.js";
import { TypeError } from "../lib/type-error.js";
import { cmp } from "../lib/comparable.js";
import { Range } from "../lib/range.js";
import { ArgumentError } from "../lib/argument-error.js";
import { NameError } from "../lib/name-error.js";
import { FrozenError } from "../lib/frozen-error.js";
import { NoMethodError } from "../lib/no-method-error.js";
import { constSet } from "../lib/include.js";
import { stringSuperclass } from "../lib/string/method-table.js";

describe("Object#inspect", () => {
  it("renders nested arrays, hashes, nil, strings and numbers as MRI does", () => {
    expect(inspect([1, [2, "a"], { ":b": 3 }, null])).toBe('[1, [2, "a"], {:b=>3}, nil]');
    expect(inspect({ a: [1, null] })).toBe('{"a"=>[1, nil]}');
    expect(inspect(["x", ":y", 2.5, true])).toBe('["x", :y, 2.5, true]');
  });

  it("renders an instance with no inspect member by rb_obj_inspect, not toString", () => {
    class Person {
      id = "9";
      toS(): string {
        return "person";
      }
    }
    expect(inspect(new Person())).toMatch(/^#<Person:0x[0-9a-f]{16} @id="9">$/);
  });

  it("renders a Set as Set#inspect does", () => {
    expect(inspect(new RbSet([1, "a"]))).toBe('#<Set: {1, "a"}>');
    const set = new RbSet<unknown>();
    set.add(set);
    expect(inspect(set)).toBe("#<Set: {#<Set: {...}>}>");
  });

  it("renders a Date seat by its to_s, not the ivar form", () => {
    const date = new Date(0);
    expect(inspect(date)).toBe(date.toString());
  });

  it("renders a Range as Range#inspect does", () => {
    expect(inspect(new Range(1, 10))).toBe("1..10");
    expect(inspect(new Range("a", null, true))).toBe('"a"...');
    expect(inspect(new Range(null, 5))).toBe("..5");
  });

  it("renders empty collections and nil", () => {
    expect(inspect([])).toBe("[]");
    expect(inspect({})).toBe("{}");
    expect(inspect(null)).toBe("nil");
    expect(inspect(undefined)).toBe("nil");
  });

  it("escapes a quote inside a string", () => {
    expect(inspect('q"u')).toBe('"q\\"u"');
  });

  it("renders a Regexp with Ruby's option letters, dotAll as m", () => {
    expect(inspect(/(david|jamis)/s)).toBe("/(david|jamis)/m");
    expect(inspect(/a\/b/is)).toBe("/a\\/b/mi");
    expect(inspect(/x/)).toBe("/x/");
    expect(inspect(new RegExp("a/b"))).toBe("/a\\/b/");
  });
  it("quotes a Symbol whose name is not a symname, as sym_inspect does", () => {
    const names = ["foo", "Foo", "foo?", "foo!", "foo=", "foo?=", "de-AT", "@a", "@@a", "$a"];
    names.push("$1", "$~", "[]", "[]=", "<=>", "==", "=", "+@", "!", "a b", "1a", "é", "@1");
    expect(names.map((name) => inspect(`:${name}`))).toEqual([
      ":foo",
      ":Foo",
      ":foo?",
      ":foo!",
      ":foo=",
      ':"foo?="',
      ':"de-AT"',
      ":@a",
      ":@@a",
      ":$a",
      ":$1",
      ":$~",
      ":[]",
      ":[]=",
      ":<=>",
      ":==",
      ':"="',
      ":+@",
      ":!",
      ':"a b"',
      ':"1a"',
      ":é",
      ':"@1"',
    ]);
  });

  it("renders a lone colon as the String it is", () => {
    expect(inspect(":")).toBe('":"');
  });

  it("follows rb_enc_symname_type's operator and sigil arms", () => {
    const names =
      "! != !~ !@ ~ ~@ + +@ - -@ * ** / % & | ^ < << <= <=> > >> >= = == === =~ [] []= [ ] ` `@ !! =! a? a! a= A= A? @a? $a? @a= @@a= $a= $- $-w $-ww $12 $0 $_ $~ $_a";
    expect(
      names
        .split(" ")
        .map((name) => inspect(`:${name}`))
        .join(" "),
    ).toBe(
      ':! :!= :!~ :"!@" :~ :"~@" :+ :+@ :- :-@ :* :** :/ :% :& :| :^ :< :<< :<= :<=> :> :>> :>= :"=" :== :=== :=~ :[] :[]= :"[" :"]" :` :"`@" :"!!" :"=!" :a? :a! :a= :A= :A? :"@a?" :"$a?" :"@a=" :"@@a=" :"$a=" :"$-" :$-w :"$-ww" :$12 :$0 :$_ :$~ :$_a',
    );
  });
});

describe("rbInspect of an ASCII-8BIT String", () => {
  it("escapes control and high bytes as \\xHH, keeping the named escapes", () => {
    expect(inspect(new Uint8Array([0x00, 0x07, 0x1b, 0x0a, 0x7f, 0x80, 0xff]))).toBe(
      '"\\x00\\a\\e\\n\\x7F\\x80\\xFF"',
    );
  });

  it("escapes an interpolation opener only within one ASCII run", () => {
    expect(inspect(new Uint8Array([0x23, 0x7b, 0x23, 0x80, 0x7b]))).toBe('"\\#{#\\x80{"');
  });

  it("keeps a literal backslash before u00 text", () => {
    expect(inspect(new Uint8Array([0x5c, 0x75, 0x30, 0x30, 0x30, 0x30]))).toBe('"\\\\u0000"');
  });
});

describe("Object#to_s", () => {
  it("answers rb_any_to_s for an instance with no to_s of its own", () => {
    class Foo {
      static toString(): string {
        return "Foo";
      }
    }
    expect(toS(new Foo())).toMatch(/^#<Foo:0x[0-9a-f]+>$/);
  });

  it("answers Set#inspect for a Set", () => {
    expect(toS(new Set([1]))).toBe(inspect(new Set([1])));
  });

  it("accepts a to_s answer that is a String and never calls to_str on it", () => {
    class Str extends stringSuperclass("eql") {
      toS(): this {
        return this;
      }
    }
    expect(toS(new Str("seat"))).toBe("seat");
    class Sub extends rbCString {
      toS(): this {
        return this;
      }

      toString(): string {
        return "sub";
      }
    }
    expect(toS(new Sub())).toBe("sub");
    class Convertible {
      toStr(): string {
        return "converted";
      }
    }
    class Wrapper {
      toS(): Convertible {
        return new Convertible();
      }
    }
    expect(toS(new Wrapper())).toMatch(/^#<Wrapper/);
  });

  it("is inspect for Array and Hash and the value's own to_s otherwise", () => {
    expect(toS(3)).toBe("3");
    expect(toS(null)).toBe("");
    expect(toS("hi")).toBe("hi");
    const bytes = new Uint8Array([0x80, 0x81]);
    expect(toS(bytes)).toBe(bytes);
    class Data {
      toString() {
        return bytes;
      }
    }
    expect(toS(new Data())).toBe(bytes);
    let sends = 0;
    class Counted {
      toString() {
        sends += 1;
        return "counted";
      }
    }
    expect(toS(new Counted())).toBe("counted");
    expect(sends).toBe(1);
    expect(toS([{ a: 1 }])).toBe('[{"a"=>1}]');
  });

  it("is the class name for a class", () => {
    class Named {
      perform() {}
    }
    expect(toS(Named)).toBe("Named");
    expect(toSSend(Named)).toBe("Named");
    class Custom {
      static toS() {
        return "custom";
      }
    }
    expect(toS(Custom)).toBe("custom");
  });

  it("sends to_s to a receiver defining it", () => {
    expect(toS(new Range(1, 3))).toBe("1..3");
    class Ported {
      toS(): string {
        return "ported";
      }
    }
    expect(toS(new Ported())).toBe("ported");
    expect(toS(Object.assign(() => {}, { toS: () => "proc" }))).toBe("proc");
    class Unported {
      toS(): number {
        return 1;
      }
    }
    expect(toS(new Unported())).toMatch(/^#<Unported/);
  });
});

describe("Object#respond_to_missing?", () => {
  it("answers false for every name", () => {
    expect(objRespondToMissing({ id: 1 }, "id", false)).toBe(false);
    expect(objRespondToMissing({}, "missing", true)).toBe(false);
  });
});

describe("Object#respond_to?", () => {
  it("asks respond_to_missing? for an undefined method", () => {
    class Ghost {
      m() {}
      n() {}
      respondToMissing = (method: string) => method === "m";
    }
    for (const method of ["m", "n"]) rbModUndefMethod(Ghost, method);
    expect(basicObjRespondTo(new Ghost(), "m")).toBe(true);
    expect(basicObjRespondTo(new Ghost(), "n")).toBe(false);
  });

  it("answers for a method the receiver's class defines, nil included", () => {
    expect(basicObjRespondTo({ id: 1 }, "id")).toBe(true);
    expect(basicObjRespondTo({}, "id")).toBe(false);
    expect(basicObjRespondTo(null, "toString")).toBe(true);
    expect(basicObjRespondTo(null, "id")).toBe(false);
  });

  it("answers and dispatches the methods bound on a Temporal seat", () => {
    const date = { [Symbol.toStringTag]: "Temporal.PlainDate" };
    const plain = { toPlainDate: () => date };
    const datetime = { [Symbol.toStringTag]: "Temporal.PlainDateTime", ...plain };
    expect(basicObjRespondTo(date, "toDate")).toBe(true);
    expect(basicObjRespondTo(datetime, "toDate")).toBe(true);
    expect(basicObjRespondTo({ [Symbol.toStringTag]: "Temporal.Instant" }, "toDate")).toBe(false);
    expect(basicObjRespondTo("2026-01-01", "toDate")).toBe(false);
    expect(rbFSend(date, "toDate")).toBe(date);
    expect(rbFSend(datetime, "toDate")).toBe(date);
  });

  it("does not answer length or name for a Proc", () => {
    expect(basicObjRespondTo((a: unknown, b: unknown) => [a, b], "length")).toBe(false);
    expect(basicObjRespondTo(function named() {}, "name")).toBe(false);
    expect(basicObjRespondTo(() => {}, "call")).toBe(true);
    expect(basicObjRespondTo("abc", "length")).toBe(true);
    expect(basicObjRespondTo([1], "length")).toBe(true);
  });

  it("sends an overridden respond_to? and otherwise falls back to the default", () => {
    // vendor/ruby/v3.3.11/vm_method.c:2882 vm_respond_to, :2945 the basic_obj_respond_to fallback.
    const overriding = { isRespondTo: (mid: string) => mid === "name" };
    expect(rbObjRespondTo(overriding, "name")).toBe(true);
    expect(rbObjRespondTo(overriding, "respondTo")).toBe(false);
    expect(rbObjRespondTo({ id: 1 }, "id")).toBe(true);
  });

  it("answers a writer name= for an accessor's setter, not for a getter alone", () => {
    class Klass {
      static get reader(): number {
        return 1;
      }
      static get option(): number {
        return 1;
      }
      static set option(_value: number) {}
    }
    expect(basicObjRespondTo(Klass, "option=")).toBe(true);
    expect(basicObjRespondTo(class extends Klass {}, "option=")).toBe(true);
    expect(basicObjRespondTo(Klass, "reader=")).toBe(false);
    expect(basicObjRespondTo(Klass, "missing=")).toBe(false);
  });

  it("answers to_str for a String, which String.prototype does not define", () => {
    // vendor/ruby/v3.3.11/string.c:12177 rb_define_method(rb_cString, "to_str", rb_str_to_s, 0).
    expect(basicObjRespondTo("foo bar", "toStr")).toBe(true);
    expect(basicObjRespondTo({}, "toStr")).toBe(false);
  });

  it("answers to_ary for an Array, which Array.prototype does not define", () => {
    // vendor/ruby/v3.3.11/array.c:8619 rb_define_method(rb_cArray, "to_ary", rb_ary_to_ary_m, 0).
    expect(basicObjRespondTo([], "toAry")).toBe(true);
    expect(basicObjRespondTo({}, "toAry")).toBe(false);
  });

  it("answers a String for the method table rb_f_send dispatches it through", () => {
    // vendor/ruby/v3.3.11/vm_method.c:2864 basic_obj_respond_to.
    expect(basicObjRespondTo("abc", "upcase")).toBe(true);
    expect(basicObjRespondTo("abc", "dup")).toBe(true);
    expect(basicObjRespondTo("abc", "nope")).toBe(false);
    expect(basicObjRespondTo(1, "upcase")).toBe(false);
    expect(toS("abc")).toBe("abc");
  });

  it("answers each for a Range and sends it to Range#each", () => {
    const range = new Range(1, 3);
    const yielded: unknown[] = [];
    expect(rbObjRespondTo(range, "each")).toBe(true);
    expect(rbFSend(range, "each", (v: unknown) => yielded.push(v))).toBe(range);
    expect(yielded).toEqual([1, 2, 3]);
  });

  it("answers each_pair for a Hash, which an Array does not define", () => {
    // vendor/ruby/v3.3.11/hash.c:7218 rb_hash_each_pair.
    expect(basicObjRespondTo({ a: 1 }, "eachPair")).toBe(true);
    expect(basicObjRespondTo(new Map([["a", 1]]), "eachPair")).toBe(true);
    expect(basicObjRespondTo(["a"], "eachPair")).toBe(false);
  });

  it("answers to_hash for a Hash with the receiver, which a plain object does not define", () => {
    // vendor/ruby/v3.3.11/hash.c:3497 rb_hash_to_hash.
    const hash = { a: 1 };
    const map = new Map([["a", 1]]);
    expect(basicObjRespondTo(hash, "toHash")).toBe(true);
    expect(basicObjRespondTo(map, "toHash")).toBe(true);
    expect(basicObjRespondTo([], "toHash")).toBe(false);
    expect(rbFSend(hash, "toHash")).toBe(hash);
    expect(rbFSend(map, "toHash")).toBe(map);
  });

  it("answers Hash#to_s with Hash#inspect", () => {
    const hash = new Hash().set(":error", "Denied.");
    expect(rbObjRespondTo(hash, "toS")).toBe(true);
    expect(rbFSend(hash, "toS")).toBe(inspect(hash));
  });

  it("answers a class instance from its own chain only, never from a core receiver's table", () => {
    class Record {
      each() {}
    }
    const record = new Record();
    for (const mid of ["toStr", "toAry", "eachPair", "toHash", "get", "isEmpty", "upcase"]) {
      expect(basicObjRespondTo(record, mid)).toBe(false);
    }
    expect(basicObjRespondTo(record, "each")).toBe(true);
    expect(basicObjRespondTo(record, "toYaml")).toBe(true);
    expect(basicObjRespondTo(new Set([1]), "isInclude")).toBe(true);
    expect(basicObjRespondTo(new Uint8Array(1), "bytesize")).toBe(true);
    expect(basicObjRespondTo(1, "isFinite")).toBe(true);
    expect(basicObjRespondTo(1n, "isInfinite")).toBe(true);
    expect(basicObjRespondTo("abc", "toSym")).toBe(true);
    expect(basicObjRespondTo([1], "toA")).toBe(true);
    expect(basicObjRespondTo([1], "partition")).toBe(true);
    expect(basicObjRespondTo(new Map(), "get")).toBe(true);
    expect(basicObjRespondTo({ a: 1 }, "eachPair")).toBe(true);
    expect(basicObjRespondTo({ a: 1 }, "toHash")).toBe(true);
    expect(basicObjRespondTo({ a: 1 }, "get")).toBe(true);
    expect(basicObjRespondTo(new Set([1]), "each")).toBe(true);
    expect(basicObjRespondTo(new Set([1]), "isEmpty")).toBe(true);
    class PlainDate {
      get [Symbol.toStringTag]() {
        return "Temporal.PlainDate";
      }
    }
    expect(basicObjRespondTo(new PlainDate(), "toDate")).toBe(true);
    const seated = "Date" in TEMPORAL_METHOD_TABLE;
    const dateTable = (TEMPORAL_METHOD_TABLE.Date ??= {});
    dateTable.probe = () => null;
    TEMPORAL_METHOD_TABLE.rbCDate.probe = () => null;
    try {
      expect(basicObjRespondTo(new Date(), "probe")).toBe(true);
      expect(basicObjRespondTo(new (class Stamp extends Date {})(), "probe")).toBe(true);
      expect(basicObjRespondTo(new rbCDate(), "probe")).toBe(true);
    } finally {
      delete dateTable.probe;
      if (!seated) delete TEMPORAL_METHOD_TABLE.Date;
      delete TEMPORAL_METHOD_TABLE.rbCDate.probe;
    }
  });

  it("answers a respond_to_missing? defined on the prototype after the first query", () => {
    class Late {}
    expect(basicObjRespondTo(new Late(), "dynamic")).toBe(false);
    rbModDefineMethod(Late, "respondToMissing", (mid: string) => mid === "dynamic");
    expect(basicObjRespondTo(new Late(), "dynamic")).toBe(true);
  });

  it("reads respond_to_missing? and respond_to? off the receiver before its prototype", () => {
    class Dynamic {
      respondToMissing(mid: string) {
        return mid === "dynamic";
      }
    }
    expect(basicObjRespondTo(new Dynamic(), "dynamic")).toBe(true);
    const own = Object.assign(new Dynamic(), { respondToMissing: () => true });
    expect(basicObjRespondTo(own, "other")).toBe(true);
    expect(basicObjRespondTo(new Dynamic(), "other")).toBe(false);
    class Overriding {
      isRespondTo(mid: string) {
        return mid === "name";
      }
    }
    expect(rbObjRespondTo(new Overriding(), "name")).toBe(true);
    expect(rbObjRespondTo(new Overriding(), "isRespondTo")).toBe(false);
  });

  it("answers [] for an Array, a Hash and a String, whose JS values index without a method", () => {
    for (const obj of ["abc", [1], new Map(), {}]) {
      expect(basicObjRespondTo(obj, "get")).toBe(true);
    }
    expect(basicObjRespondTo(new Set([1]), "get")).toBe(false);
    expect(basicObjRespondTo(null, "get")).toBe(false);
    expect(basicObjRespondTo(true, "get")).toBe(false);
  });

  it("answers each for an Array, a Set and a Hash, which their JS values do not define", () => {
    for (const obj of [["-h"], new Set([1]), new Map(), {}]) {
      expect(rbObjRespondTo(obj, "each")).toBe(true);
    }
    expect(rbObjRespondTo("-h", "each")).toBe(false);
    expect(rbObjRespondTo(1, "each")).toBe(false);
    const yielded: unknown[] = [];
    for (const obj of [["-h"], new Set([1]), new Map([["a", 1]]), { b: 2 }]) {
      expect(rbFSend(obj, "each", (i: unknown) => yielded.push(i))).toBe(obj);
    }
    expect(yielded).toEqual(["-h", 1, ["a", 1], ["b", 2]]);
  });

  it("answers include? for the core collections and to_sym for a String, which their JS values do not define", () => {
    for (const obj of ["abc", [1], new Set([1]), new Map(), {}]) {
      expect(basicObjRespondTo(obj, "isInclude")).toBe(true);
    }
    expect(basicObjRespondTo("abc", "toSym")).toBe(true);
    expect(basicObjRespondTo([1], "toSym")).toBe(false);
    expect(basicObjRespondTo(1, "isInclude")).toBe(false);
  });

  it("answers Module#respond_to? for a class: its methods, not its static data or Function.prototype", () => {
    class Klass {
      static data = 1;
      static method(): void {}
      static get reader(): number {
        return 1;
      }
    }
    class Sub extends Klass {}
    expect(basicObjRespondTo(Sub, "method")).toBe(true);
    expect(basicObjRespondTo(Sub, "reader")).toBe(true);
    expect(basicObjRespondTo(Sub, "data")).toBe(false);
    for (const name of ["call", "apply", "bind", "hasOwnProperty"]) {
      expect(basicObjRespondTo(Sub, name)).toBe(false);
    }
  });
});

describe("rbObjInspect", () => {
  it("renders a self-referencing ivar as ... instead of recursing", () => {
    class Node {
      self: unknown = null;
      inspect(): string {
        return rbObjInspect(this);
      }
    }
    const node = new Node();
    node.self = node;
    expect(node.inspect()).toMatch(/^#<Node:0x[0-9a-f]{16} @self=#<Node:0x[0-9a-f]{16} \.\.\.>>$/);
  });
});

describe("rbObjId", () => {
  it("is stable per object and OBJ_ID_INCREMENT apart", () => {
    const a = {};
    const b = {};
    const id = rbObjId(a);

    expect(rbObjId(a)).toBe(id);
    expect(rbObjId(b)).toBe(id + 20);
  });

  it("answers a special constant's own VALUE", () => {
    expect(rbObjId(null)).toBe(4);
    expect(rbObjId(undefined)).toBe(4);
    expect(rbObjId(true)).toBe(20);
    expect(rbObjId(false)).toBe(0);
    expect(rbObjId(1)).toBe(3);
    expect(rbObjId(-3)).toBe(-5);
    expect(rbObjId(21n)).toBe(43);
    expect(rbObjId(1.5)).toBe(-18014398509481982n);
    expect(rbObjId(2.0000000000000004)).toBe(10);
  });

  it("hands a string, a Bignum and a non-flonum Float a fresh heap id per send", () => {
    expect(rbObjId("a")).not.toBe(rbObjId("a"));
    expect(rbObjId(2n ** 70n)).not.toBe(rbObjId(2n ** 70n));
    expect(rbObjId(1e-300)).not.toBe(rbObjId(1e-300));
    expect(rbObjId(NaN)).not.toBe(rbObjId(NaN));
  });
});

class Req {
  field = "f";
  get host(): string {
    return "example.org";
  }
  subdomain(): string {
    return "clients";
  }
}

describe("rbFSend include?", () => {
  it("answers for the core receivers with no isInclude entry of their own", () => {
    expect(rbFSend("rubyist", "isInclude", "ruby")).toBe(true);
    expect(rbFSend([1, 2], "isInclude", 2)).toBe(true);
    expect(rbFSend(new Set([1]), "isInclude", 2)).toBe(false);
    expect(rbFSend(new Map([["a", 1]]), "isInclude", "a")).toBe(true);
    expect(rbFSend({ a: 1 }, "isInclude", "a")).toBe(true);
    expect(rbFSend({ a: 1 }, "isInclude", "toString")).toBe(false);
  });

  it("looks a Set or Hash member up by eql?", () => {
    class Point {
      constructor(readonly x: number) {}
      eql(other: unknown): boolean {
        return other instanceof Point && other.x === this.x;
      }
      hash(): number {
        return this.x;
      }
    }
    expect(rbFSend(new Set([new Point(1)]), "isInclude", new Point(1))).toBe(true);
    expect(rbFSend(new Set([new Point(1)]), "isInclude", new Point(2))).toBe(false);
    expect(rbFSend(new Map([[new Point(1), 1]]), "isInclude", new Point(1))).toBe(true);
  });

  it("raises NoMethodError for nil", () => {
    const send = (): unknown => rbFSend(null, "isInclude", 1);
    expect(send).toThrow(NoMethodError);
    expect(send).toThrow("undefined method 'include?' for nil");
  });

  it("raises NoMethodError for a receiver that does not define it", () => {
    expect(() => rbFSend(1, "isInclude", 1)).toThrow(NoMethodError);
  });

  it("raises TypeError for String#include? with a non-String", () => {
    expect(() => rbFSend("rubyist", "isInclude", 1)).toThrow(
      "no implicit conversion of Integer into String",
    );
  });
});

describe("rbFSend", () => {
  it("dispatches ENUMERABLE_METHOD_TABLE on an iterable, not on an each-only object", () => {
    const table = ENUMERABLE_METHOD_TABLE as Record<string, (self: Iterable<number>) => number>;
    table.firstOne = (self) => [...self][0];
    try {
      const iterable = new (class {
        *[Symbol.iterator]() {
          yield 7;
        }
      })();
      const eachOnly = new (class {
        each(block: (i: number) => void) {
          block(7);
        }
      })();
      expect(rbFSend(iterable, "firstOne")).toBe(7);
      expect(basicObjRespondTo(iterable, "firstOne")).toBe(true);
      expect(basicObjRespondTo(eachOnly, "firstOne")).toBe(false);
      expect(() => rbFSend(eachOnly, "firstOne")).toThrow(NoMethodError);
    } finally {
      delete table.firstOne;
    }
  });

  it("answers a String receiver with the Ruby method over String.prototype's", () => {
    expect(rbFSend("a  b", "split", " ", -1)).toEqual(["a", "b"]);
    expect(rbFSend(",a,,b,", "split", ",", -1)).toEqual(["", "a", "", "b", ""]);
    expect(rbFSend(",a,,b,", "split", ",")).toEqual(["", "a", "", "b"]);
  });

  it("raises NoMethodError carrying the receiver and args for an undefined method", () => {
    for (const [recv, d] of [
      [null, "nil"],
      [true, "true"],
      [false, "false"],
    ] as const) {
      let error: NoMethodError | undefined;
      try {
        rbFSend(recv, "nope", 1, 2);
      } catch (e) {
        error = e as NoMethodError;
      }
      expect(error).toBeInstanceOf(NoMethodError);
      expect(error!.message).toBe(`undefined method 'nope' for ${d}`);
      expect(error!.receiver()).toBe(recv);
      expect(error!.args()).toEqual([1, 2]);
    }
  });

  it("sends a writer to a setName method, the conventions table's other writer spelling", () => {
    class Host {
      static log: unknown[] = [];
      static setDefineMethodAttribute(name: string, opts: object): string {
        this.log.push([name, opts]);
        return name;
      }
      name: string | undefined;
      setFirstName(value: string): void {
        this.name = value;
      }
      _setReflections(): void {}
    }
    expect(rbObjRespondTo(Host, "defineMethodAttribute=")).toBe(true);
    expect(rbObjRespondTo(Host, "defineMethodMissing=")).toBe(false);
    expect(rbFSend(Host, "defineMethodAttribute=", "title", { as: "title" })).toBe("title");
    expect(Host.log).toEqual([["title", { as: "title" }]]);

    const host = new Host();
    expect(rbObjRespondTo(host, "firstName=")).toBe(true);
    rbFSend(host, "first_name=", "David");
    expect(host.name).toBe("David");
    expect(rbObjRespondTo(host, "_reflections=")).toBe(false);
  });

  it("calls a method, a getter, or reads a field by name", () => {
    const req = new Req();
    expect(rbFSend(req, "subdomain")).toBe("clients");
    expect(rbFSend(req, "host")).toBe("example.org");
    expect(rbFSend(req, "field")).toBe("f");
  });

  it("sends a String a method String is reopened with, and one JS String lacks", () => {
    expect(rbFSend("abc", "upcase")).toBe("ABC");
    expect(rbFSend("abc", "toUpperCase")).toBe("ABC");
    expect(() => rbFSend("abc", "nope")).toThrow(NoMethodError);
  });

  it("public_send dispatches a defined method as send does", () => {
    const req = new Req();
    expect(rbFSend(req, "subdomain")).toBe(rbFSend(req, "subdomain"));
    expect(rbFSend(req, ":subdomain")).toBe("clients");
    expect(() => rbFSend(req, null)).toThrow("nil is not a symbol nor a string");
    expect(() => rbFSend(req, { toStr: () => 1 })).toThrow(
      "can't convert Hash to String (Hash#to_str gives Integer)",
    );
    expect(() => rbFSend(req, "nope")).toThrow(NoMethodError);
  });

  it("raises NoMethodError for an unbound name", () => {
    expect(() => rbFSend(new Req(), "nope")).toThrow(NoMethodError);
  });

  it("sends an operator by its Ruby name", () => {
    expect(rbFSend(2, ">", 1)).toBe(true);
    expect(rbFSend(1, ">=", 1)).toBe(true);
    expect(rbFSend(2, "<", 1)).toBe(false);
    expect(rbFSend(1n, "<=", 2)).toBe(true);
    expect(rbFSend("b", ">", "a")).toBe(true);
    expect(rbFSend([1], "==", [1])).toBe(true);
    expect(rbFSend(1, "!=", "a")).toBe(true);
    expect(rbFSend(1, "==", "a")).toBe(false);
    expect(rbFSend(2, ":>", 1)).toBe(true);
    expect(rbFSend(1, ":!=", 1)).toBe(false);
  });

  it("answers respond_to? for an operator on the receivers it is sent to", () => {
    for (const recv of [1, 1n, 1.5, "a", Uint8Array.of(97), new Date(0), new Rational(1, 2)]) {
      for (const op of [">", ">=", "<", "<=", "==", "!="]) {
        expect(rbObjRespondTo(recv, op)).toBe(true);
      }
    }
    for (const recv of [null, true, [1], { a: 1 }, new Req()]) {
      expect(rbObjRespondTo(recv, ">")).toBe(false);
      expect(rbObjRespondTo(recv, "==")).toBe(true);
    }
    expect(rbObjRespondTo([1], "+")).toBe(true);
    expect(rbObjRespondTo(null, "+")).toBe(false);
  });

  it("answers false for an ordering operator with a BigDecimal NaN on either side", () => {
    const nan = new BigDecimal("NaN");
    for (const real of [1, 2n ** 70n, 1.5, rbDbl2num(1), NaN, new BigDecimal("1")]) {
      for (const op of ["<", "<=", ">", ">="]) {
        expect([rbFSend(real, op, nan), rbFSend(nan, op, real)]).toEqual([false, false]);
      }
    }
    expect(rbFSend(nan, "<", new Rational(1, 2))).toBe(false);
    expect(rbFSend(new BigDecimal("1"), "<", NaN)).toBe(false);
    expect(rbFSend(NaN, "<", new BigDecimal("1"))).toBe(false);
    expect(rbFSend(rbDbl2num(1), "<", NaN)).toBe(false);
    expect(rbFSend(rbDbl2num(1), "<", new BigDecimal("2"))).toBe(true);
    expect(() => rbFSend(nan, "<", "a")).toThrow(ArgumentError);
  });

  it("raises ArgumentError for an ordering operator <=> cannot place", () => {
    expect(() => rbFSend(1, ">", "a")).toThrow(ArgumentError);
    expect(() => rbFSend(1, ">", "a")).toThrow("comparison of Integer with String failed");
    expect(() => rbFSend("a", "<", 1)).toThrow(ArgumentError);
  });

  it("answers false for an ordering operator with a NaN operand, as Float does", () => {
    for (const op of [">", ">=", "<", "<="]) {
      expect(rbFSend(NaN, op, 1)).toBe(false);
      expect(rbFSend(1, op, NaN)).toBe(false);
    }
  });

  it("sends == to the receiver's own ==", () => {
    const recv = { equals: (other: unknown) => other === "same" };
    expect(rbFSend(recv, "==", "same")).toBe(true);
    expect(rbFSend(recv, "!=", "same")).toBe(false);
  });

  it("raises NoMethodError for an ordering operator the receiver does not define", () => {
    expect(() => rbFSend(null, ">", 1)).toThrow(NoMethodError);
    expect(() => rbFSend([1], ">", [0])).toThrow(NoMethodError);
    expect(() => rbFSend(true, "<", false)).toThrow(NoMethodError);
  });

  it("answers infinite? for a Float and an Integer, whose JS values do not define it", () => {
    for (const obj of [Infinity, -Infinity, 1.5, NaN, 1, 1n]) {
      expect(rbObjRespondTo(obj, "isInfinite")).toBe(true);
    }
    expect(rbFSend(Infinity, "isInfinite")).toBe(1);
    expect(rbFSend(-Infinity, "isInfinite")).toBe(-1);
    expect(rbFSend(1.5, "isInfinite")).toBe(null);
    expect(rbFSend(NaN, "isInfinite")).toBe(null);
    expect(rbFSend(1n, "isInfinite")).toBe(null);
    expect(rbObjRespondTo("1", "isInfinite")).toBe(false);
    expect(() => rbFSend("1", "isInfinite")).toThrow(NoMethodError);
  });

  it("answers odd? and even? for an Integer alone", () => {
    expect(rbFSend(3, ":odd?")).toBe(true);
    expect(rbFSend(4, ":even?")).toBe(true);
    expect(rbFSend(-3, "isEven")).toBe(false);
    expect(rbFSend(4n, "isEven")).toBe(true);
    expect(rbFSend(4n, "isOdd")).toBe(false);
    expect(() => rbFSend(1.5, "isOdd")).toThrow(NoMethodError);
  });

  it("dispatches a method a package defines on Object, after the receiver's own", () => {
    OBJECT_METHOD_TABLE.isProbe = (self: unknown, other: unknown) => [self, other];
    try {
      expect(rbFSend(3, ":probe?", 4)).toEqual([3, 4]);
      expect(rbFSend({ "probe?": () => "own" }, ":probe?")).toBe("own");
    } finally {
      delete OBJECT_METHOD_TABLE.isProbe;
    }
    expect(() => rbFSend(3, ":probe?", 4)).toThrow(NoMethodError);
  });
});

describe("rbFSend to an accessor reader", () => {
  it("serves a repeated reader send, and still reads an own property over it", () => {
    class Book {
      get title(): string {
        return "inherited";
      }
    }
    const book = new Book();
    expect(rbFSend(book, "title")).toBe("inherited");
    expect(rbFSend(book, "title")).toBe("inherited");
    const own = Object.defineProperty(new Book(), "title", { value: "own" });
    expect(rbFSend(own, "title")).toBe("own");
    expect(() => rbFSend(book, "title", 1)).toThrow(/wrong number of arguments/);
  });

  it("raises what the reader raises, on the first send and on a repeated one", () => {
    const error = new Error("boom");
    class Book {
      get title(): string {
        throw error;
      }
    }
    const book = new Book();
    expect(() => rbFSend(book, "title")).toThrow(error);
    expect(() => rbFSend(book, "title")).toThrow(error);
  });

  it("sends to the method a later define_method seats over a reader", () => {
    class Book {
      get title(): string {
        return "reader";
      }
    }
    const book = new Book();
    expect(rbFSend(book, "title")).toBe("reader");
    expect(rbFSend(book, "title")).toBe("reader");
    rbModDefineMethod(Book, "title", (suffix: string = "") => `method${suffix}`);
    expect(rbFSend(book, "title")).toBe("method");
    expect(rbFSend(book, "title", "!")).toBe("method!");
  });

  it("reads the reader a later define_method seats", () => {
    class Book {
      get title(): string {
        return "first";
      }
    }
    class Novel extends Book {}
    const novel = new Novel();
    expect(rbFSend(novel, "title")).toBe("first");
    expect(rbFSend(novel, "title")).toBe("first");
    rbModDefineMethod(Novel, "title", { get: () => "second" });
    expect(rbFSend(novel, "title")).toBe("second");
  });
});

describe("rbFSend to_s", () => {
  it("answers each receiver's own to_s", () => {
    expect(
      [1, 1.5, new Number(1), 10n, true, false, null, "a", [1, "b"], { toS: () => "tag" }].map(
        (x) => rbFSend(x, "to_s"),
      ),
    ).toEqual(["1", "1.5", "1.0", "10", "true", "false", "", "a", '[1, "b"]', "tag"]);
  });

  it("takes a base for an Integer alone", () => {
    expect([rbFSend(255, "to_s", 16), rbFSend(255n, "to_s", 2)]).toEqual(["ff", "11111111"]);
    expect(() => rbFSend(255, "to_s", 37)).toThrow(new ArgumentError("invalid radix 37"));
    expect(() => rbFSend("a", "to_s", 16)).toThrow(ArgumentError);
    for (const base of ["16", null]) expect(() => rbFSend(255, "to_s", base)).toThrow(TypeError);
  });
});

describe("rbProcCall", () => {
  it("reads a zero-argument call reader through send_internal", () => {
    class Reader {
      get call(): number {
        return 5;
      }
    }
    expect(rbProcCall(new Reader())).toBe(5);
  });

  it("applies a proc to the arguments", () => {
    expect(rbProcCall((a: number, b: number) => a + b, 1, 2)).toBe(3);
  });

  it("calls a receiver's own call with the receiver as self", () => {
    const app = {
      prefix: "hi ",
      call(name: string) {
        return this.prefix + name;
      },
    };
    expect(rbProcCall(app, "bob")).toBe("hi bob");
  });

  it("calls a class's static call with the class as self", () => {
    class Endpoint {
      static greeting = "hi ";
      static call(name: string) {
        return this.greeting + name;
      }
    }
    expect(rbProcCall(Endpoint, "bob")).toBe("hi bob");
  });

  it("sends call to a receiver without one, reaching method_missing", () => {
    const ghost = {
      methodMissing(name: string, ...args: unknown[]) {
        return [name, ...args];
      },
    };
    expect(rbProcCall(ghost, 1)).toEqual(["call", 1]);
  });

  it("raises NoMethodError for a receiver that answers no call", () => {
    expect(() => rbProcCall(3)).toThrow(NoMethodError);
    expect(() => rbProcCall(3)).toThrow("undefined method 'call' for an instance of Integer");
    expect(() => rbProcCall(null)).toThrow("undefined method 'call' for nil");
  });
});

describe("CLASS_METHOD_TABLE", () => {
  it("makes a class, and not a module or an instance, respond to a method a package defines on Class", () => {
    class Probe {}
    CLASS_METHOD_TABLE.classProbe = () => undefined;
    try {
      expect(rbObjRespondTo(Probe, "classProbe")).toBe(true);
      expect(rbObjRespondTo(new Probe(), "classProbe")).toBe(false);
      expect(rbObjRespondTo({}, "classProbe")).toBe(false);
    } finally {
      delete CLASS_METHOD_TABLE.classProbe;
    }
    expect(rbObjRespondTo(Probe, "classProbe")).toBe(false);
  });
});

describe("rbModMethodDefined", () => {
  it("answers a public method or accessor, inherited or own", () => {
    class SubReq extends Req {}
    expect(rbModMethodDefined(Req, "subdomain")).toBe(true);
    expect(rbModMethodDefined(Req, "host")).toBe(true);
    expect(rbModMethodDefined(SubReq, "subdomain")).toBe(true);
  });

  it("does not answer a field, an Object.prototype member, or an unknown name", () => {
    expect(rbModMethodDefined(Req, "field")).toBe(false);
    expect(rbModMethodDefined(Req, "hasOwnProperty")).toBe(false);
    expect(rbModMethodDefined(Req, "nope")).toBe(false);
  });
});

describe("rbModDefineMethod", () => {
  it("replaces an own method, whose super reaches the ancestor, not the replaced definition", () => {
    class Parent {
      greet(): string {
        return "parent";
      }
    }
    class Child extends Parent {}
    const define = () =>
      rbModDefineMethod(Child, "greet", function greet(this: object): unknown {
        return `child:${rbCallSuper(this, greet) as string}`;
      });
    define();
    define();
    expect(new Child().greet()).toBe("child:parent");
  });

  it("replaces an included module's method, whose super reaches that module", () => {
    class Parent {
      greet(): string {
        return "parent";
      }
    }
    class Child extends Parent {}
    const Greeting = {
      greet(this: object): string {
        return `module:${rbCallSuper(this, Greeting.greet) as string}`;
      },
    };
    include(Child, Greeting);
    const define = () =>
      rbModDefineMethod(Child, "greet", function greet(this: object): unknown {
        return `child:${rbCallSuper(this, greet) as string}`;
      });
    define();
    define();
    expect(new Child().greet()).toBe("child:module:parent");
  });

  it("remove_method of a define_method over an included copy exposes the module's method again", () => {
    class Parent {
      greet(): string {
        return "parent";
      }
    }
    class Child extends Parent {}
    const Greeting = {
      greet(this: object): string {
        return `module:${rbCallSuper(this, Greeting.greet) as string}`;
      },
    };
    include(Child, Greeting);
    rbModDefineMethod(Child, "greet", function greet(this: object): unknown {
      return `child:${rbCallSuper(this, greet) as string}`;
    });
    rbModRemoveMethod(Child, "greet");
    expect(new Child().greet()).toBe("module:parent");
  });

  it("defines an instance method on the class, which method_defined? sees without its ancestors", () => {
    class Parent {}
    class Child extends Parent {}
    expect(
      rbModDefineMethod(Parent, "greet", function (this: object) {
        return this.constructor.name;
      }),
    ).toBe("greet");
    expect((new Child() as unknown as { greet(): string }).greet()).toBe("Child");
    expect(rbModMethodDefined(Child, "greet")).toBe(true);
    expect(rbModMethodDefined(Child, "greet", false)).toBe(false);
    expect(rbModMethodDefined(Parent, "greet", false)).toBe(true);
  });

  it("defines a class's singleton method as a static, a reader as its accessor", () => {
    class Book {}
    class Novel extends Book {}
    rbModDefineMethod({ prototype: Book }, "statuses", { get: () => "values" });
    rbModDefineMethod({ prototype: Book }, "count", () => 2);
    expect((Novel as unknown as { statuses: string }).statuses).toBe("values");
    expect((Novel as unknown as { count(): number }).count()).toBe(2);
    expect("statuses" in Book.prototype).toBe(false);
  });
});

describe("rbModAttrReader / rbModAttrWriter / rbModMethodDefined", () => {
  describe("between two modules with the same accessor", () => {
    const accessor = (name: string) =>
      class {
        static readonly [classModule] = true;
        get title(): string {
          return name;
        }
        set title(value: string) {
          (this as { _title?: string })._title = name + value;
        }
      };
    const A = accessor("A");
    const B = accessor("B");

    it("keeps the class's reader, and takes the later module's writer", () => {
      class Book {}
      include(Book, A);
      rbModAttrReader(Book, "title");
      include(Book, B);
      const book = new Book() as { title: string };
      book.title = "x";
      expect(book.title).toBe("Bx");
      expect(methodOwner(Book.prototype, "title")).toBe(Book);
      expect(methodOwner(Book.prototype, "title=")).toBe(B);
    });

    it("keeps the class's writer, and takes the later module's reader", () => {
      class Book {}
      include(Book, A);
      rbModAttrWriter(Book, "title");
      include(Book, B);
      const book = new Book() as { title: string; _title?: string };
      book.title = "x";
      expect(book.title).toBe("B");
      expect(book._title).toBe("x");
    });

    it("keeps both where the class defines both", () => {
      class Book {}
      include(Book, A);
      rbModAttrReader(Book, "title");
      rbModAttrWriter(Book, "title");
      include(Book, B);
      const book = new Book() as { title: string };
      book.title = "x";
      expect(book.title).toBe("x");
    });

    it("keeps an accessor rbModDefineMethod defines over the class's reader", () => {
      class Book {}
      include(Book, A);
      rbModAttrReader(Book, "title");
      rbModDefineMethod(Book, "title", {
        get(this: { _title?: string }) {
          return this._title;
        },
        set(this: { _title?: string }, value: string) {
          this._title = `own ${value}`;
        },
      });
      include(Book, B);
      const book = new Book() as { title: string };
      book.title = "x";
      expect(book.title).toBe("own x");
      expect(methodOwner(Book.prototype, "title=")).toBe(Book);
    });

    it("takes the later module's writer where rbModDefineMethod defines only the reader", () => {
      class Book {}
      include(Book, A);
      rbModDefineMethod(Book, "title", {
        get(this: { _title?: string }) {
          return this._title;
        },
      });
      include(Book, B);
      const book = new Book() as { title: string };
      book.title = "x";
      expect(book.title).toBe("Bx");
    });

    it("restores the module's accessor when the class's reader is removed", () => {
      class Book {}
      include(Book, A);
      rbModAttrReader(Book, "title");
      rbModRemoveMethod(Book, "title");
      const book = new Book() as { title: string; _title?: string };
      book.title = "x";
      expect(book.title).toBe("A");
      expect(book._title).toBe("Ax");
      include(Book, B);
      expect(book.title).toBe("B");
    });

    it("keeps an undefined reader undefined, and takes the later module's writer", () => {
      class Book {}
      include(Book, A);
      rbModUndefMethod(Book, "title");
      include(Book, B);
      const book = new Book() as { title?: string; _title?: string };
      book.title = "x";
      expect(book.title).toBeUndefined();
      expect(book._title).toBe("Bx");
    });

    it("finds no reader where the class body defines only the writer", () => {
      class Book {
        set title(value: string) {
          (this as { _title?: string })._title = value;
        }
      }
      expect(methodOwner(Book.prototype, "title")).toBeNull();
      expect(methodOwner(Book.prototype, "title=")).toBe(Book);
    });

    it("takes a module's writer where the class defines only the reader", () => {
      class Book {}
      rbModAttrReader(Book, "title");
      include(Book, B);
      const book = new Book() as { title: string };
      book.title = "x";
      expect(book.title).toBe("Bx");
      expect(methodOwner(Book.prototype, "title")).toBe(Book);
      expect(methodOwner(Book.prototype, "title=")).toBe(B);
    });
  });

  it("defines a plain-object module's reader where include() copies it", () => {
    const mod = {};
    rbModAttrReader({ prototype: mod }, "x");
    class K {
      _x = 1;
    }
    include(K, mod);
    expect(new K() as unknown as { x: number }).toHaveProperty("x", 1);

    class C {}
    rbModAttrReader(C, "x");
    expect(Object.getOwnPropertyDescriptor(C.prototype, "x")!.enumerable).toBe(false);
  });

  it("defines a reader and a writer over one ivar, each keeping the other half", () => {
    class Person {}
    expect(rbModMethodDefined(Person, "name")).toBe(false);
    expect(rbModMethodDefined(Person, "name=")).toBe(false);

    rbModAttrReader(Person, "name");
    expect(rbModMethodDefined(Person, "name")).toBe(true);
    expect(rbModMethodDefined(Person, "name=")).toBe(false);

    rbModAttrWriter(Person, "name");
    expect(rbModMethodDefined(Person, "name=")).toBe(true);

    const person = new Person() as { name: unknown };
    expect(person.name).toBeNull();
    person.name = "dhh";
    expect(person.name).toBe("dhh");
    expect(rbObjIvarGet(person, "@name")).toBe("dhh");
  });

  it("keeps an inherited writer when only the reader is defined", () => {
    class Base {
      written: unknown;
      set title(value: unknown) {
        this.written = value;
      }
    }
    class Sub extends Base {}
    rbModAttrReader(Sub, "title");

    const sub = new Sub();
    sub.title = "x";
    expect(sub.written).toBe("x");
    expect(sub.title).toBeNull();
  });
});

describe("rbObjIsKindOf", () => {
  it("answers an instance of a class whose Symbol.hasInstance asks rbObjIsKindOf", () => {
    class Hooked {
      static [Symbol.hasInstance](other: unknown): boolean {
        return rbObjIsKindOf(other, this);
      }
    }
    class Sub extends Hooked {}
    expect(rbObjIsKindOf(new Sub(), Hooked)).toBe(true);
    expect(rbObjIsKindOf({}, Hooked)).toBe(false);
    expect(rbObjClass(new Sub())).toBe(Sub);
  });

  it("answers a core seat by the class rbObjClass names, not by its JS prototype", () => {
    class Stamp extends Date {}
    expect(rbObjIsKindOf(new Date(0), Date)).toBe(false);
    expect(rbObjIsKindOf(new Stamp(0), Date)).toBe(true);
    expect(rbObjIsKindOf(new Uint8Array(1), Uint8Array)).toBe(false);
    expect(rbObjIsKindOf(new Uint8Array(1), rbCString)).toBe(true);
    expect(rbObjIsKindOf([1], Array)).toBe(true);
    expect(rbObjIsKindOf({}, Object)).toBe(true);
    expect(rbObjIsKindOf(new Hash(), Map)).toBe(true);
  });

  it("is false against a function with no prototype of its own", () => {
    class Plain {}
    expect(rbObjIsKindOf(new Plain(), () => {})).toBe(false);
    expect(rbObjIsKindOf(new Plain(), async () => {})).toBe(false);
    expect(rbObjIsKindOf(new Plain(), { method() {} }.method)).toBe(false);
  });

  it("classes a Hash, a module object, a singleton-classed object and a core seat as before", () => {
    class Plain {}
    const plain = new Plain();
    rbObjSingletonClass(plain);
    expect(rbObjClass(plain)).toBe(Plain);
    expect(rbObjClass(new Hash())).toBe(Hash);
    expect(rbObjClass({})).toBe(Hash);
    expect(rbObjClass(defineModule({}))).toBe(rbCModule);
    expect(rbObjClass([])).toBe(Array);
    expect(rbObjClass(new Map())).toBe(Map);
    expect(rbObjClass(/x/)).toBe(RegExp);
    expect(rbObjClass(new Uint8Array(1))).toBe(rbCString);
    expect(rbObjClass(Object.create(Plain.prototype))).toBe(Plain);
  });

  it("answers through the class, its superclasses and its included modules", () => {
    class Base {}
    class Sub extends Base {}
    const mod = defineModule({});
    include(Base, mod);
    expect(rbObjIsKindOf(new Sub(), Sub)).toBe(true);
    expect(rbObjIsKindOf(new Sub(), Base)).toBe(true);
    expect(rbObjIsKindOf(new Sub(), mod)).toBe(true);
    expect(rbObjIsKindOf(new Base(), Sub)).toBe(false);
    expect(rbObjIsKindOf(new Sub(), Kernel)).toBe(true);
    expect(rbObjIsKindOf(new Sub(), rbCBasicObject)).toBe(true);
  });

  it("answers for a module included by an included module", () => {
    class K {}
    const m2 = defineModule({});
    const m1 = defineModule({});
    include(m1, m2);
    include(K, m1);
    expect(rbObjIsKindOf(new K(), m1)).toBe(true);
    expect(rbObjIsKindOf(new K(), m2)).toBe(true);
    expect(rbModAncestors(K)).toContain(m2);
  });

  it("answers Set for JS's own Set, the class ruby-compat's Set reopens", () => {
    const native = new globalThis.Set([1]);
    expect(rbObjIsKindOf(native, RbSet)).toBe(true);
    expect(rbObjIsKindOf(new RbSet([1]), RbSet)).toBe(true);
    expect(rbObjIsKindOf(native, rbCBasicObject)).toBe(true);
    expect(rbObjIsKindOf(native, Hash)).toBe(false);
  });

  it("raises TypeError for an argument that is no class or module", () => {
    expect(() => rbObjIsKindOf(1, 5)).toThrow(TypeError);
    expect(() => rbObjIsKindOf(1, 5)).toThrow("class or module required");
    expect(() => rbObjIsKindOf(1, null)).toThrow("class or module required");
  });

  it("reads every Numeric seat as a Numeric", () => {
    for (const n of [1, 1.5, 1n, new Rational(1, 2), new BigDecimal("1.1"), new Complex(1, 0)]) {
      expect(rbObjIsKindOf(n, rbCNumeric)).toBe(true);
      expect(rbObjIsKindOf(n, rbCTime)).toBe(false);
    }
    expect(rbObjIsKindOf("1", rbCNumeric)).toBe(false);
    expect(rbObjIsKindOf(null, rbCNumeric)).toBe(false);
  });

  it("reads the Time, DateTime and Date seats", () => {
    expect(rbObjIsKindOf(new Date(0), rbCTime)).toBe(true);
    const instant = { [Symbol.toStringTag]: "Temporal.Instant", epochNanoseconds: 0n };
    expect(rbObjIsKindOf(instant, rbCTime)).toBe(true);
    const dateTime = { [Symbol.toStringTag]: "Temporal.PlainDateTime" };
    expect(rbObjIsKindOf(dateTime, rbCDateTime)).toBe(true);
    expect(rbObjIsKindOf(dateTime, rbCDate)).toBe(true);
    const date = { [Symbol.toStringTag]: "Temporal.PlainDate" };
    expect(rbObjIsKindOf(date, rbCDate)).toBe(true);
    expect(rbObjIsKindOf(date, rbCDateTime)).toBe(false);
    expect(rbObjIsKindOf(date, rbCTime)).toBe(false);
  });
});

describe("rbModAncestors / rbModInstanceMethod", () => {
  it("orders an included Module above the class and names the owner of a method", () => {
    class Base {
      serialize(): void {}
    }
    class Sub extends Base {}
    const mod = defineModule({ cast() {} });
    include(Sub, mod);
    expect(rbModAncestors(Sub)).toEqual([Sub, mod, Base, Object, Kernel, rbCBasicObject]);
    expect(rbModInstanceMethod(Sub, "cast").owner).toBe(mod);
    expect(rbModInstanceMethod(Sub, "serialize").owner).toBe(Base);
    expect(() => rbModInstanceMethod(Sub, "nope")).toThrow(NameError);
  });

  it("superMethod resumes the lookup above the owner, and bindCall dispatches the entry", () => {
    class Base {
      cast(): string {
        return "base";
      }
    }
    class Sub extends Base {
      cast(): string {
        return "sub";
      }
    }
    const mod = defineModule({
      get title() {
        return "generated";
      },
    });
    include(Sub, mod);
    const sub = new Sub();

    const cast = rbModInstanceMethod(Sub, "cast");
    expect(cast.owner).toBe(Sub);
    expect(cast.bindCall(sub)).toBe("sub");
    expect(cast.superMethod()!.owner).toBe(Base);
    expect(cast.superMethod()!.bindCall(sub)).toBe("base");
    expect(cast.superMethod()!.superMethod()).toBeNull();
    expect(rbModInstanceMethod(Sub, "title").bindCall(sub)).toBe("generated");
  });

  it("names the module include() copied a method from, and the class for its own", () => {
    const first = { cast() {}, serialize() {} };
    const second = { cast() {} };
    class Mixin {
      deserialize(): void {}
    }
    class Type {
      serialize(): void {}
    }
    include(Type, first);
    include(Type, second);
    include(Type, Mixin);
    const ancestors = rbModAncestors(Type);
    expect(ancestors.slice(0, 4)).toEqual([Type, Mixin, second, first]);
    expect(rbModInstanceMethod(Type, "cast").owner).toBe(second);
    expect(rbModInstanceMethod(Type, "deserialize").owner).toBe(Mixin);
    expect(rbModInstanceMethod(Type, "serialize").owner).toBe(Type);
  });

  it("raises NameError for an Object.prototype member, which method_defined? does not answer", () => {
    class Type {}
    expect(rbModMethodDefined(Type, "hasOwnProperty")).toBe(false);
    expect(() => rbModInstanceMethod(Type, "hasOwnProperty")).toThrow(NameError);
  });
});

describe("Kernel#instance_variable_get / instance_variable_set", () => {
  class Holder {
    fooBar = 1;
    _items: number[] = [];
    get items(): number[] {
      return this._items;
    }
  }
  rbDeclareIvar(Holder, "@items", "_items");
  class SubHolder extends Holder {}

  it("names each field by its declaration or the field-name rule", () => {
    expect(rbObjInstanceVariables(new Holder())).toEqual(["@foo_bar", "@items"]);
  });

  it("reads and writes the declared field, never through the reader", () => {
    const o = new SubHolder();
    expect(rbObjIvarSet(o, "@items", [2])).toEqual([2]);
    expect(o._items).toEqual([2]);
    expect(Object.hasOwn(o, "items")).toBe(false);
    expect(rbObjIvarGet(o, "@items")).toEqual([2]);
    expect(rbObjIvarGet(o, "@foo_bar")).toBe(1);
    expect(rbObjIvarGet(o, "@missing")).toBeNull();
    expect(rbObjIvarGet(new SubHolder(), "@constructor")).toBeNull();
    rbObjIvarSet(o, "@é", 4);
    expect(rbObjIvarGet(o, "@é")).toBe(4);
    rbObjIvarSet(o, "@_cache_key", 3);
    expect(Object.hasOwn(o, "_cacheKey")).toBe(true);
    expect(rbObjInstanceVariables(o)).toContain("@_cache_key");
  });

  it("removes a declared field and answers its value", () => {
    const o = new SubHolder();
    rbObjIvarSet(o, "@items", [3]);
    expect(rbObjRemoveInstanceVariable(o, "@items")).toEqual([3]);
    expect(Object.hasOwn(o, "_items")).toBe(false);
    expect(() => rbObjRemoveInstanceVariable(o, "@items")).toThrow(
      "instance variable @items not defined",
    );
    expect(() => rbObjRemoveInstanceVariable(o, "items")).toThrow(NameError);
    expect(() => rbObjRemoveInstanceVariable(Object.freeze(new SubHolder()), "@foo_bar")).toThrow(
      FrozenError,
    );
  });

  it("reports each field under a name that reads the same field back", () => {
    const o = Object.assign(new Holder(), { a_1: 5, HTTP: 6, fooBAR: 7 });
    expect(rbObjInstanceVariables(o)).toEqual([
      "@foo_bar",
      "@items",
      "@a_1",
      "@HTTP",
      "@foo_b_a_r",
    ]);
    expect([
      rbObjIvarGet(o, "@a_1"),
      rbObjIvarGet(o, "@HTTP"),
      rbObjIvarGet(o, "@foo_b_a_r"),
    ]).toEqual([5, 6, 7]);
  });

  it("raises FrozenError on a frozen receiver", () => {
    expect(() => rbObjIvarSet(Object.freeze(new Holder()), "@items", [])).toThrow(FrozenError);
  });

  it("raises NameError for a name that is not an ivar name", () => {
    expect(() => rbObjIvarGet(new Holder(), "foo")).toThrow(NameError);
    expect(() => rbObjIvarGet(new Holder(), "@1a")).toThrow(NameError);
    expect(() => rbObjIvarSet(new Holder(), "foo", 1)).toThrow(
      "`foo' is not allowed as an instance variable name",
    );
  });

  it("validates and maps each name the same way on every read", () => {
    const o = new Holder();
    for (let i = 0; i < 2; i++) {
      rbObjIvarSet(o, "@foo_bar", i);
      expect(rbObjIvarGet(o, "@foo_bar")).toBe(i);
      expect((o as unknown as { fooBar: number }).fooBar).toBe(i);
      expect(() => rbObjIvarGet(o, "@1a")).toThrow(NameError);
    }
  });
});

describe("Class#superclass", () => {
  it("answers the parent of a class nothing was extended onto, and null at the root", () => {
    class Parent {}
    class Child extends Parent {}

    expect(rbClassSuperclass(Child)).toBe(Parent);
    expect(rbClassSuperclass(Parent)).toBeNull();
  });
});

describe("Module#name", () => {
  const Outer = { name: "Outer::Space" };
  class Base {}
  class Derived extends Base {}
  class Nested {}
  rbSetClassPathString(Base, Outer, "Base");
  rbSetClassPathString(Nested, Base, "Nested");

  it("is the path rb_set_class_path_string gave the class under its cbase", () => {
    expect(rbModName(Base)).toBe("Outer::Space::Base");
    expect(rbModName(Nested)).toBe("Outer::Space::Base::Nested");
    expect(rbModToS(Base)).toBe("Outer::Space::Base");
  });

  it("is the class's own name while unpathed, and nil for an anonymous class", () => {
    expect(rbModName(Derived)).toBe("Derived");
    expect(rbModName(class {})).toBeNull();
    expect(rbModName(class extends Base {})).toBeNull();
  });

  it("is what rb_obj_class reports for an instance", () => {
    expect(rbObjClassname(new Base())).toBe("Outer::Space::Base");
    expect(rbObjClassname(new Derived())).toBe("Derived");
    expect(rbObjClassname(Derived)).toBe("Class");
    expect(rbObjClassname(() => {})).toBe("Proc");
    expect(rbObjClassname(new (class extends Base {})())).toMatch(/^#<Class:0x[0-9a-f]+>$/);
  });
});

describe("rb_obj_class over trails' date and hash seats", () => {
  const tagged = (tag: string) => ({ [Symbol.toStringTag]: tag });

  it("answers Date, DateTime and Time for the Temporal plain shapes and a JS Date", () => {
    expect(rbObjClassname(tagged("Temporal.PlainDate"))).toBe("Date");
    expect(rbObjClassname(tagged("Temporal.PlainDateTime"))).toBe("DateTime");
    expect(rbObjClassname(tagged("Temporal.PlainTime"))).toBe("Time");
    expect(rbObjClassname(new Date(0))).toBe("Time");
    expect(rbObjClassname(new (class Stamp extends Date {})(0))).toBe("Stamp");
  });

  it("orders two PlainTimes by their own compare, not on an instant they do not carry", () => {
    class PlainTime {
      readonly [Symbol.toStringTag] = "Temporal.PlainTime";
      constructor(readonly hour: number) {}
      static compare(l: PlainTime, r: PlainTime): number {
        return Math.sign(l.hour - r.hour);
      }
    }
    expect(cmp(new PlainTime(1), new PlainTime(2))).toBe(-1);
  });

  it("answers Hash for a record whose prototype chain holds no class", () => {
    class Klass {}
    expect(rbObjClassname(Object.create({ inherited: "x" }))).toBe("Hash");
    expect(rbObjClassname(Object.create(Object.create(null)))).toBe("Hash");
    expect(rbObjClassname(Object.create({ constructor: Klass }))).toBe("Hash");
    expect(rbObjClassname(new Klass())).toBe("Klass");
  });
});

describe("rbObjClass of a function", () => {
  const evaluate = (source: string): unknown => new Function(`return ${source}`)();

  it("is Class for every spelling of a class, a built-in and a Proxy of a class", () => {
    for (const klass of [
      class {},
      evaluate("class/**/{}"),
      evaluate("class // c\n{}"),
      evaluate("class/* a */Foo/* b */{}"),
      Object.freeze(class {}),
      Map,
      new Proxy(class {}, {}),
    ]) {
      expect(rbObjClass(klass)).toBe(rbCClass);
      expect(rbObjIsProc(klass)).toBe(false);
    }
  });

  it("is Proc for a function, frozen, locked or named class", () => {
    const locked = function () {};
    Object.defineProperty(locked, "prototype", { writable: false });
    for (const proc of [
      () => {},
      function () {},
      Object.freeze(function () {}),
      locked,
      { class() {} }.class,
      Math.max,
    ]) {
      expect(rbObjClass(proc)).toBe(rbCProc);
      expect(rbObjIsProc(proc)).toBe(true);
    }
  });
});

describe("isNil", () => {
  it("is true for both JS spellings of nil", () => {
    expect(isNil(null)).toBe(true);
    expect(isNil(undefined)).toBe(true);
  });

  it("is false for a receiver with no nil? of its own", () => {
    expect(isNil(0)).toBe(false);
    expect(isNil("")).toBe(false);
    expect(isNil(false)).toBe(false);
    expect(isNil({})).toBe(false);
  });

  it("is false for an instance whose class defines no nil?", () => {
    expect(isNil(new (class {})())).toBe(false);
    expect(
      isNil(
        new (class {
          isNil(): boolean {
            return true;
          }
        })(),
      ),
    ).toBe(true);
  });

  it("answers through the receiver's own nil?", () => {
    expect(isNil({ isNil: () => true })).toBe(true);
    expect(isNil({ isNil: () => false })).toBe(false);
  });
});

describe("toS", () => {
  it("answers a Symbol's name and any other receiver's to_s", () => {
    expect(toSSend(Symbol.for("name"))).toBe("name");
    expect(toSSend(":name")).toBe(":name");
    expect(toSSend("name")).toBe("name");
    expect(toSSend(1)).toBe("1");
    expect(toSSend(null)).toBe("");
  });
});

describe("String#to_s (trails)", () => {
  it("rbObjAsString answers a String that starts with a colon unchanged, as toS does", () => {
    expect(toS(":memory:")).toBe(":memory:");
    expect(toSSend(":memory:")).toBe(":memory:");
  });

  it("reads a primitive -0 as the Integer 0 and a boxed one as the Float -0.0", () => {
    expect(toS(-0)).toBe("0");
    expect(toS(0 * -1)).toBe("0");
    expect(toS(new Number(-0))).toBe("-0.0");
  });
});

describe("toSym", () => {
  it("answers the Symbol spelling of a JS string, which spells both a String and a Symbol", () => {
    expect(toSym("posts")).toBe(":posts");
    expect(toSym(":posts")).toBe(":posts");
  });

  it("reads a binary String as its text", () => {
    expect(toSym(new TextEncoder().encode("Any"))).toBe(toSym("Any"));
    expect(toSym(new TextEncoder().encode(":Any"))).toBe("::Any");
  });

  it("dispatches to a receiver's own to_sym", () => {
    expect(toSym({ toSym: () => ":custom" })).toBe(":custom");
  });

  it("raises NoMethodError for a receiver that defines no to_sym", () => {
    expect(() => toSym(1)).toThrow(NoMethodError);
    expect(() => toSym(1)).toThrow("undefined method 'to_sym' for an instance of Integer");
    expect(() => toSym(null)).toThrow("undefined method 'to_sym' for nil");
  });
});

describe("Exception#inspect", () => {
  class Loud extends Error {}

  it("answers the class name for an empty message", () => {
    expect(inspect(new Loud(""))).toBe("Loud");
  });

  it("wraps the class name and message", () => {
    expect(inspect(new Loud("Something made the bad noise."))).toBe(
      "#<Loud: Something made the bad noise.>",
    );
  });

  it("inspects a message carrying a newline", () => {
    expect(inspect(new Loud("a\nb"))).toBe('#<Loud:"a\\nb">');
  });

  it("names a namespaced class by its path", () => {
    class Outer {}
    class Inner extends Error {}
    constSet(Outer, "Inner", Inner);
    expect(inspect(new Inner("boom"))).toBe("#<Outer::Inner: boom>");
  });
});

describe("rb_class_inherited_p, rb_class_of and rb_absint_size", () => {
  class Base {}
  class Sub extends Base {}
  class Other {}
  const Mod = { greet: () => "hi" };
  include(Base, Mod);

  it("answers true, false or nil for Module#<=", () => {
    expect(rbClassInheritedP(Sub, Sub)).toBe(true);
    expect(rbClassInheritedP(Sub, Base)).toBe(true);
    expect(rbClassInheritedP(Base, Mod)).toBe(true);
    expect(rbClassInheritedP(Base, Sub)).toBe(false);
    expect(rbClassInheritedP(Sub, Other)).toBeNull();
    expect(() => rbClassInheritedP(Sub, 1)).toThrow("compared with non class/module");
  });

  it("answers the singleton class once an object has one", () => {
    const obj = new Sub();
    expect(rbClassOf(obj)).toBe(Sub);
    const singleton = rbObjSingletonClass(obj);
    expect(rbClassOf(obj)).toBe(singleton);
    expect(rbClassInheritedP(singleton, Base)).toBe(true);
    expect(rbClassOf(1)).toBe(rbCInteger);

    class Blob extends Uint8Array {}
    expect(rbClassOf(Uint8Array.of(1))).toBe(rbCString);
    expect(rbClassOf(Blob.of(1))).toBe(Blob);
    expect(rbClassOf(Buffer.from([1]))).toBe(rbCString);
    expect(rbObjIsKindOf(Blob.of(1), rbCString)).toBe(true);
    expect(rbClassInheritedP(Blob, rbCString)).toBe(true);
    expect(rbModAncestors(Blob)).toContain(rbCString);
  });
});

describe("Kernel#send of +", () => {
  it("adds the core receivers vm_opt_plus knows", () => {
    expect(rbFSend(1, "+", 2)).toBe(3);
    expect(rbFSend(1.5, ":+", 1)).toBe(2.5);
    expect(rbFSend("a", "+", "b")).toBe("ab");
    expect(rbFSend([1], "+", [2])).toEqual([1, 2]);
  });

  it("leaves any other receiver to its own dispatch", () => {
    const sent: unknown[][] = [];
    const recv = {
      methodMissing(mid: string, ...args: unknown[]) {
        sent.push([mid, ...args]);
        return "missing";
      },
    };

    expect(rbFSend(recv, "+", 1)).toBe("missing");
    expect(sent).toEqual([["+", 1]]);
  });
});

describe("Kernel#send to a method on a core class seat", () => {
  const seated = (klass: { prototype: object }, body: (...args: never[]) => unknown) =>
    Object.defineProperty(klass.prototype, "seatedSelf", { value: body, configurable: true });
  const unseat = (klass: { prototype: object }) =>
    delete (klass.prototype as Record<string, unknown>).seatedSelf;

  it.each([
    [rbCNilClass, null],
    [rbCTrueClass, true],
    [rbCFalseClass, false],
    [rbCInteger, 128],
    [rbCFloat, 1.5],
    [rbCString, "s"],
    [rbCSymbol, Symbol.for("s")],
  ])("finds a method defined on %o for %o", (klass, recv) => {
    seated(klass, function (this: unknown) {
      return this;
    });
    expect(rbFSend(recv, "seatedSelf")).toBe(recv);
    expect(basicObjRespondTo(recv, "seatedSelf")).toBe(true);
    unseat(klass);
    expect(() => rbFSend(recv, "seatedSelf")).toThrow(NoMethodError);
  });

  it("answers Integer#integer? for an Integer and Numeric#integer? for a Float", () => {
    expect(rbFSend(5, "isInteger")).toBe(true);
    expect(rbFSend(5.5, "isInteger")).toBe(false);
  });

  it("reaches a Symbol's seat, not String's, and no seat for a plain record or an array", () => {
    seated(rbCString, () => "String");
    expect(rbFSend("s", "seatedSelf")).toBe("String");
    for (const recv of [Symbol.for("s"), {}, []]) {
      expect(basicObjRespondTo(recv, "seatedSelf")).toBe(false);
      expect(() => rbFSend(recv, "seatedSelf")).toThrow(NoMethodError);
    }
    unseat(rbCString);
  });

  it("reaches Hash's seat for a plain record and rbCArray's for an array", () => {
    rbModDefineMethod(Hash, "seatedSelf", () => "Hash");
    rbModDefineMethod(rbCArray, "seatedSelf", () => "Array");
    expect(rbFSend(new Hash(), "seatedSelf")).toBe("Hash");
    expect(rbFSend({}, "seatedSelf")).toBe("Hash");
    expect(rbFSend([], "seatedSelf")).toBe("Array");
    expect(basicObjRespondTo({}, "seatedSelf")).toBe(true);
    expect(basicObjRespondTo([], "seatedSelf")).toBe(true);
    unseat(Hash);
    unseat(rbCArray);
  });

  it("sends a Map a method Hash is reopened with", () => {
    rbModDefineMethod(Hash, "seatedSize", function (this: Map<unknown, unknown>) {
      return this.size;
    });
    expect(rbFSend(new Map([[1, 2]]), "seatedSize")).toBe(1);
    expect(Object.hasOwn(Map.prototype, "seatedSize")).toBe(false);
    delete (Hash.prototype as { seatedSize?: unknown }).seatedSize;
  });

  it("reaches rbCRegexp's seat for a regular expression, and leaves RegExp.prototype alone", () => {
    rbModDefineMethod(rbCRegexp, "seatedSelf", () => "Regexp");
    expect(rbFSend(/a/, "seatedSelf")).toBe("Regexp");
    expect(basicObjRespondTo(/a/, "seatedSelf")).toBe(true);
    expect("seatedSelf" in RegExp.prototype).toBe(false);
    unseat(rbCRegexp);
  });

  it("leaves Hash's class body off a plain record, so a plain record or an array does not respond to toJSON", () => {
    expect(basicObjRespondTo({}, "toJSON")).toBe(false);
    expect(basicObjRespondTo([], "toJSON")).toBe(false);
    expect(basicObjRespondTo({}, "each")).toBe(true);
    expect(basicObjRespondTo(new Hash(), "toJSON")).toBe(true);
  });

  it("answers a method defined on Hash for a plain record, a reader included", () => {
    rbModDefineMethod(Hash, "zzDefinedOnHash", function (this: object) {
      return Object.keys(this).length;
    });
    rbModDefineMethod(Hash, "zzReaderOnHash", {
      get(this: object) {
        return "reader";
      },
    });
    try {
      expect(rbObjRespondTo({ a: 1 }, "zzDefinedOnHash")).toBe(true);
      expect(rbFSend({ a: 1, b: 2 }, "zzDefinedOnHash")).toBe(2);
      expect(rbFSend({}, "zzReaderOnHash")).toBe("reader");
      expect(rbObjRespondTo([], "zzDefinedOnHash")).toBe(false);
    } finally {
      delete (Hash.prototype as unknown as Record<string, unknown>).zzDefinedOnHash;
      delete (Hash.prototype as unknown as Record<string, unknown>).zzReaderOnHash;
      rbClearMethodCache();
    }
  });
});

describe("rbClassNewInstance", () => {
  it("answers the value trails carries for a Hash and a String, and constructs any other class", () => {
    expect(rbClassNewInstance(Hash)).toEqual(new Hash());
    expect(rbClassNewInstance(rbCString)).toBe("");
    expect(rbClassNewInstance(Array)).toEqual([]);
    expect(rbObjClass(rbClassNewInstance(rbCClass))).toBe(rbCClass);
  });

  class Connection {
    readonly log: string[] = [];

    protected constructor(
      readonly host: string,
      readonly port: number,
    ) {}

    static async new<T extends Connection>(
      this: { prototype: T },
      host: string,
      port: number,
    ): Promise<T> {
      const obj = rbClassNewInstance(this, host, port);
      await Promise.resolve();
      obj.log.push("Connection");
      return obj;
    }
  }

  class TlsConnection extends Connection {}

  class PooledConnection extends Connection {
    protected constructor(host: string, port: number) {
      super(host, port);
    }

    static override async new<T extends Connection>(
      this: { prototype: T },
      host: string,
      port: number,
    ): Promise<T> {
      const obj = await (super.new as typeof Connection.new<T>).call(this, host, port);
      obj.log.push("PooledConnection");
      return obj;
    }
  }

  it("forwards its arguments to the constructor", async () => {
    const conn = await Connection.new("localhost", 5432);
    expect([conn.host, conn.port]).toEqual(["localhost", 5432]);
    // @ts-expect-error the constructor is protected; Klass.new is the only way in
    expect(() => new Connection("localhost", 5432)).not.toThrow();
  });

  it("builds a subclass that inherits static new as its own type", async () => {
    const conn = await TlsConnection.new("localhost", 5432);
    expectTypeOf(conn).toEqualTypeOf<TlsConnection>();
    expect(conn).toBeInstanceOf(TlsConnection);
    expect(conn.log).toEqual(["Connection"]);
  });

  it("runs the parent's async half before an overriding static new's own", async () => {
    const conn = await PooledConnection.new("localhost", 5432);
    expectTypeOf(conn).toEqualTypeOf<PooledConnection>();
    expect(conn).toBeInstanceOf(PooledConnection);
    expect(conn.log).toEqual(["Connection", "PooledConnection"]);
  });
});

describe("rbClassAttachedObject", () => {
  it("answers the attached object of a singleton class", () => {
    class Foo {}
    const obj = new Foo();
    expect(rbClassAttachedObject(rbObjSingletonClass(obj))).toBe(obj);
  });

  it("raises TypeError for a non-singleton class", () => {
    class Foo {}
    expect(() => rbClassAttachedObject(Foo)).toThrow(TypeError);
    expect(() => rbClassAttachedObject(Foo)).toThrow("`Foo' is not a singleton class");
  });
});

describe("a JS String object as a Ruby String", () => {
  it("classes a defineModule object as Module, as rbObjIsKindOf does", () => {
    const mod = defineModule({});
    expect(rbObjClass(mod)).toBe(rbCModule);
    expect(rbObjIsKindOf(mod, rbCModule)).toBe(true);
    expect(rbObjClass({})).toBe(Hash);
  });

  class MyString extends String {}

  it("classes a bare String object as String and a subclass as itself", () => {
    expect(rbObjClass(new String("a"))).toBe(rbCString);
    expect(rbObjClass(new MyString("a"))).toBe(MyString);
  });

  it("answers kind_of?(String) for a String subclass and keeps Object above it", () => {
    expect(rbObjIsKindOf(new MyString("a"), rbCString)).toBe(true);
    expect(rbObjIsKindOf(new MyString("a"), Object)).toBe(true);
    expect(rbObjIsKindOf(new MyString("a"), rbCSymbol)).toBe(false);
  });
});

describe("rbObjIsKindOf(obj, Module)", () => {
  it("answers a named plain-object module and a class, not a bare hash", () => {
    class Outer {}
    const mod = {};
    constSet(Outer, "Inner", mod);
    expect(rbObjIsKindOf(mod, rbCModule)).toBe(true);
    expect(rbObjIsKindOf(Outer, rbCModule)).toBe(true);
    expect(rbObjIsKindOf({ a: 1 }, rbCModule)).toBe(false);
  });
});

describe("rbFSend writer cache", () => {
  it("re-resolves a writer after the method cache is cleared", () => {
    class Point {
      _x: unknown = null;
      setX(v: unknown): void {
        this._x = v;
      }
    }
    const p = new Point();
    rbFSend(p, "x=", 1);
    expect(p._x).toBe(1);
    Point.prototype.setX = function (this: Point, v: unknown) {
      this._x = [v];
    };
    rbClearMethodCache();
    rbFSend(p, "x=", 2);
    expect(p._x).toEqual([2]);
  });

  it("dispatches a receiver's own writer over the cached one", () => {
    class Point {
      _x: unknown = null;
      setX(v: unknown): void {
        this._x = v;
      }
    }
    const a = new Point();
    const b = new Point();
    rbFSend(a, "x=", 1);
    Object.defineProperty(b, "x=", { value: (v: unknown) => (b._x = `own ${v}`) });
    rbFSend(b, "x=", 1);
    expect(b._x).toBe("own 1");
  });

  it("re-resolves a writer after a module is prepended", () => {
    class Point {
      _x: unknown = null;
      setX(v: unknown): void {
        this._x = v;
      }
    }
    const p = new Point();
    rbFSend(p, "x=", 1);
    prepend(Point, {
      setX(this: Point, v: unknown) {
        this._x = ["prepended", v];
      },
    });
    rbFSend(p, "x=", 2);
    expect(p._x).toEqual(["prepended", 2]);
  });

  it("re-resolves a writer after define_method", () => {
    class Point {
      _x: unknown = null;
      setX(v: unknown): void {
        this._x = v;
      }
    }
    const p = new Point();
    rbFSend(p, "x=", 1);
    rbModDefineMethod(Point, "x=", function (this: Point, v: unknown) {
      this._x = ["defined", v];
    });
    rbFSend(p, "x=", 2);
    expect(p._x).toEqual(["defined", 2]);
  });
});

describe("a Hash subclass", () => {
  it("is a kind of Hash, as Ruby's is_a?(Hash) answers", () => {
    class Sub extends Hash<unknown, unknown> {}
    expect(rbObjIsKindOf(new Sub(), Hash)).toBe(true);
    expect(rbObjIsKindOf({}, Hash)).toBe(true);
  });
});

describe("rb_obj_as_string on a class", () => {
  it("dispatches to a class's own to_s", () => {
    class Encoding64 {
      static toString(): string {
        return "base64";
      }
    }
    expect(toS(Encoding64)).toBe("base64");
  });

  it("answers the module name for a class with no to_s of its own", () => {
    class Plain {}
    expect(toS(Plain)).toBe(rbModToS(Plain));
  });
});

describe("respond_to? on a binary String", () => {
  it("does not answer an Array-only name", () => {
    expect(rbObjRespondTo(new Uint8Array([1, 2]), "join")).toBe(false);
  });

  it("still answers String and Object names", () => {
    const str = new Uint8Array([1, 2]);
    expect(rbObjRespondTo(str, "bytesize")).toBe(true);
    expect(rbObjRespondTo(str, "toString")).toBe(true);
  });
});

describe("nameErrMesgReceiver", () => {
  it("phrases each receiver kind as name_err_mesg_to_str does", () => {
    class Customer {}
    class Nameable {
      static readonly [classModule] = true;
    }
    expect(nameErrMesgReceiver(null)).toBe("nil");
    expect(nameErrMesgReceiver(true)).toBe("true");
    expect(nameErrMesgReceiver(false)).toBe("false");
    expect(nameErrMesgReceiver(Customer)).toBe("class Customer");
    expect(nameErrMesgReceiver(Nameable)).toBe("module Nameable");
    expect(nameErrMesgReceiver(() => 1)).toBe("an instance of Proc");
    expect(nameErrMesgReceiver(new Customer())).toBe("an instance of Customer");
  });
});

describe("rbModMethodDefined on a plain-object module", () => {
  it("answers its own members and those of a module it recorded including", () => {
    const inner = { innerMethod(): void {} };
    const outer = { outerMethod(): void {} };
    include(outer, inner);
    expect(rbModMethodDefined(outer, "outerMethod")).toBe(true);
    expect(rbModMethodDefined(outer, "innerMethod")).toBe(true);
    expect(rbModMethodDefined(outer, "innerMethod", false)).toBe(false);
    expect(rbModMethodDefined(outer, "missing")).toBe(false);
  });
});

describe("Hash#store / #fetch / #delete / #clear through respond_to? and send", () => {
  it("answers and dispatches them on a plain hash", () => {
    const h: Record<string, unknown> = { a: 1 };
    for (const mid of ["store", "set", "fetch", "get", "delete", "clear", "toHash"]) {
      expect(rbObjRespondTo(h, mid)).toBe(true);
    }
    expect(rbFSend(h, "store", "b", 2)).toBe(2);
    expect(rbFSend(h, "fetch", "b")).toBe(2);
    expect(rbFSend(h, "get", "a")).toBe(1);
    expect(rbFSend(h, "delete", "a")).toBe(1);
    expect(h).toEqual({ b: 2 });
    expect(rbFSend(h, "clear")).toBe(h);
    expect(h).toEqual({});
  });

  it("raises FrozenError when clearing a frozen hash", () => {
    expect(() => rbFSend(Object.freeze({ a: 1 }), "clear")).toThrow(FrozenError);
  });

  it("answers and dispatches store and fetch on a Map", () => {
    const m = new Map<string, number>();
    expect(rbObjRespondTo(m, "store")).toBe(true);
    expect(rbObjRespondTo(m, "fetch")).toBe(true);
    rbFSend(m, "store", "a", 1);
    expect(rbFSend(m, "fetch", "a")).toBe(1);
  });
});

describe("rbFSend method cache", () => {
  it("re-resolves a method after the method cache is cleared", () => {
    class Visitor {
      visitNode(node: unknown): unknown {
        return ["first", node];
      }
    }
    const v = new Visitor();
    expect(rbFSend(v, "visitNode", 1)).toEqual(["first", 1]);
    Visitor.prototype.visitNode = (node: unknown) => ["second", node];
    rbClearMethodCache();
    expect(rbFSend(v, "visitNode", 2)).toEqual(["second", 2]);
  });

  it("dispatches a receiver's own method over the cached one", () => {
    class Visitor {
      visitNode(): string {
        return "proto";
      }
    }
    const a = new Visitor();
    const b = new Visitor();
    expect(rbFSend(a, "visitNode")).toBe("proto");
    Object.defineProperty(b, "visitNode", { value: () => "own" });
    expect(rbFSend(b, "visitNode")).toBe("own");
  });

  it("resolves per prototype, and a getter is not cached as a method", () => {
    class A {
      name(): string {
        return "a";
      }
    }
    class B {
      get name(): string {
        return "b";
      }
    }
    expect(rbFSend(new A(), "name")).toBe("a");
    expect(rbFSend(new B(), "name")).toBe("b");
    expect(rbFSend(new A(), "name")).toBe("a");
  });

  it("sees a prototype method replaced by plain assignment, without a cache clear", () => {
    class Visitor {
      visitNode(): string {
        return "first";
      }
    }
    const v = new Visitor();
    expect(rbFSend(v, "visitNode")).toBe("first");
    Visitor.prototype.visitNode = () => "second";
    expect(rbFSend(v, "visitNode")).toBe("second");
  });

  it("resolves a name sent to alternating prototypes", () => {
    class A {
      visitNode(): string {
        return "a";
      }
    }
    class B {
      visitNode(): string {
        return "b";
      }
    }
    const a = new A();
    const b = new B();
    for (let i = 0; i < 3; i++) {
      expect(rbFSend(a, "visitNode")).toBe("a");
      expect(rbFSend(b, "visitNode")).toBe("b");
    }
  });

  it("re-resolves after a module is prepended", () => {
    class Visitor {
      visitNode(): string {
        return "own";
      }
    }
    const v = new Visitor();
    expect(rbFSend(v, "visitNode")).toBe("own");
    prepend(Visitor, {
      visitNode(this: Visitor) {
        return "prepended";
      },
    });
    expect(rbFSend(v, "visitNode")).toBe("prepended");
  });

  it("re-resolves after the receiver's singleton class is created", () => {
    class Visitor {
      visitNode(): string {
        return "class";
      }
    }
    const v = new Visitor();
    expect(rbFSend(v, "visitNode")).toBe("class");
    rbModDefineMethod(rbObjSingletonClass(v), "visitNode", () => "singleton");
    expect(rbFSend(v, "visitNode")).toBe("singleton");
    expect(rbFSend(new Visitor(), "visitNode")).toBe("class");
  });

  it("dispatches native Array and Map methods, and falls through for Date", () => {
    expect(rbFSend([3, 1, 2], "includes", 2)).toBe(true);
    expect(rbFSend(new Map([["k", 1]]), "get", "k")).toBe(1);
    expect(rbFSend(new Date(0), "getTime")).toBe(0);
  });

  it("dispatches a Proxy receiver as sendInternal does, by descriptor", () => {
    class Collector {
      html(): string {
        return "html";
      }
    }
    const proxy = new Proxy(new Collector(), {
      get(target, key, receiver) {
        return key === "html" ? () => "trapped" : Reflect.get(target, key, receiver);
      },
    });
    expect(rbFSend(new Collector(), "html")).toBe("html");
    expect(rbFSend(proxy, "html")).toBe("html");
  });

  it("raises NoMethodError for a name the receiver does not answer", () => {
    expect(() => rbFSend(new (class {})(), "visitMissing")).toThrow(NoMethodError);
  });
});

describe("basicObjRespondTo on a String instance", () => {
  it("answers no STRING_METHOD_TABLE name it cannot dispatch", () => {
    expect(rbObjRespondTo(new String("x"), "toS")).toBe(false);
    expect(toS(new String("x"))).toBe("x");
  });
});

describe("rbObjRespondTo method cache", () => {
  it("answers a method defined after the first query", () => {
    class Widget {}
    const widget = new Widget();
    expect(rbObjRespondTo(widget, "spin")).toBe(false);
    rbModDefineMethod(Widget, "spin", () => "spun");
    expect(rbObjRespondTo(widget, "spin")).toBe(true);
  });

  it("keeps an undefined method unbound until it is defined again", () => {
    class Widget {
      spin(): string {
        return "spun";
      }
    }
    class Gadget extends Widget {}
    rbModDefineMethod(Gadget, "spin", { value: undefined });
    const gadget = new Gadget();
    expect(rbObjRespondTo(gadget, "spin")).toBe(false);
    expect(rbObjRespondTo(gadget, "spin")).toBe(false);
    rbModDefineMethod(Gadget, "spin", () => "spun again");
    expect(rbObjRespondTo(gadget, "spin")).toBe(true);
  });

  it("answers an own method after a negative answer for its prototype", () => {
    class Widget {}
    expect(rbObjRespondTo(new Widget(), "spin")).toBe(false);
    const widget = Object.assign(new Widget(), { spin: () => "spun" });
    expect(rbObjRespondTo(widget, "spin")).toBe(true);
    expect(rbObjRespondTo(new Widget(), "spin")).toBe(false);
  });

  it("answers per object for an own Symbol.toStringTag on a shared prototype", () => {
    class Seat {}
    expect(rbObjRespondTo(new Seat(), "toDate")).toBe(false);
    const date = Object.assign(new Seat(), { [Symbol.toStringTag]: "Temporal.PlainDate" });
    expect(rbObjRespondTo(date, "toDate")).toBe(true);
    expect(rbObjRespondTo(new Seat(), "toDate")).toBe(false);
  });

  it("answers a method a raw prototype write defines after rbClearMethodCache", () => {
    class Widget {}
    const widget = new Widget();
    expect(rbObjRespondTo(widget, "spin")).toBe(false);
    Object.defineProperty(Widget.prototype, "spin", { value: () => "spun", configurable: true });
    rbClearMethodCache();
    expect(rbObjRespondTo(widget, "spin")).toBe(true);
  });

  it("answers a String and a Symbol apart for one name", () => {
    rbModDefineMethod(rbCSymbol, "spin", () => "spun");
    try {
      expect(rbObjRespondTo("posts", "spin")).toBe(false);
      expect(rbObjRespondTo(Symbol.for("posts"), "spin")).toBe(true);
      expect(rbObjRespondTo("posts", "spin")).toBe(false);
    } finally {
      delete (rbCSymbol.prototype as Record<string, unknown>).spin;
      rbClearMethodCache();
    }
    expect(rbObjRespondTo(Symbol.for("posts"), "spin")).toBe(false);
  });

  it("answers a method String gains after a negative answer", () => {
    expect(rbObjRespondTo("posts", "spin")).toBe(false);
    Object.defineProperty(String.prototype, "spin", { value: () => "spun", configurable: true });
    try {
      expect(rbObjRespondTo("posts", "spin")).toBe(true);
    } finally {
      delete (String.prototype as unknown as Record<string, unknown>).spin;
    }
    expect(rbObjRespondTo("posts", "spin")).toBe(false);
    Object.defineProperty(String.prototype, "respondToMissing", {
      value: (mid: string) => mid === "spin",
      configurable: true,
    });
    try {
      expect(rbObjRespondTo("posts", "spin")).toBe(true);
    } finally {
      delete (String.prototype as unknown as Record<string, unknown>).respondToMissing;
    }
    expect(rbObjRespondTo("posts", "spin")).toBe(false);
  });

  it("consults respondToMissing on every call", () => {
    let answer = false;
    class Ghost {
      respondToMissing(): boolean {
        return answer;
      }
    }
    const ghost = new Ghost();
    expect(rbObjRespondTo(ghost, "boo")).toBe(false);
    answer = true;
    expect(rbObjRespondTo(ghost, "boo")).toBe(true);
  });
});

describe("rbFSend reaches what rbObjRespondTo answers", () => {
  it("dispatches a CLASS_METHOD_TABLE entry on a class", () => {
    const table = CLASS_METHOD_TABLE as Record<string, (self: unknown, x: string) => string>;
    table.classProbe = (_self, x) => `probed ${x}`;
    try {
      class Klass {}
      expect(rbObjRespondTo(Klass, "classProbe")).toBe(true);
      expect(rbFSend(Klass, "classProbe", "x")).toBe("probed x");
    } finally {
      delete CLASS_METHOD_TABLE.classProbe;
    }
  });

  it("answers an OBJECT_METHOD_TABLE entry on any receiver", () => {
    expect(rbObjRespondTo(3, "instanceExec")).toBe(true);
    expect(
      rbFSend(3, "instanceExec", 2, function (this: number, n: number) {
        return this + n;
      }),
    ).toBe(5);
  });

  it("sends the core names respond_to? binds on a String and an Array", () => {
    const sends: [unknown, string, unknown[], unknown][] = [
      ["posts", "toSym", [], ":posts"],
      ["posts", "toStr", [], "posts"],
      ["posts", "isEmpty", [], false],
      ["posts", "isInclude", ["os"], true],
      [[1, 2], "toAry", [], [1, 2]],
      [[1, 2], "isEmpty", [], false],
      [[1, 2], "isInclude", [2], true],
      [[1, 2], "get", [1], 2],
      [new Set([1]), "isInclude", [1], true],
      [new Set(), "isEmpty", [], true],
      [new Map(), "isEmpty", [], true],
      [{}, "isEmpty", [], true],
      [new Map([[1, 2]]), "isInclude", [1], true],
      [{ a: 1 }, "isInclude", ["a"], true],
      [{ a: 1 }, "eachPair", [() => null], { a: 1 }],
    ];
    for (const [recv, mid, args, expected] of sends) {
      expect(rbObjRespondTo(recv, mid)).toBe(true);
      expect(rbFSend(recv, mid, ...args)).toEqual(expected);
    }
  });

  it("sends an is-spelled predicate only when respond_to? answers it", () => {
    const record = { isValid: () => 7 };
    expect(rbObjRespondTo(record, "valid?")).toBe(false);
    expect(() => rbFSend(record, "valid?")).toThrow(NoMethodError);
    const odd = { isOdd: () => 7 };
    expect(rbObjRespondTo(odd, "odd?")).toBe(false);
    expect(() => rbFSend(odd, "odd?")).toThrow(NoMethodError);
  });

  it("resolves a Map verb the same way through rbFSend and rbCheckFuncall", () => {
    expect(rbFSend(new Map([[1, 2]]), "delete", 1)).toBe(2);
    expect(rbCheckFuncall(new Map([[1, 2]]), "delete", 1)).toBe(2);
  });

  it("finds an Array's own members ahead of Enumerable", () => {
    expect(rbCheckFuncall([1], "constructor")).toEqual([]);
  });

  it("raises NoMethodError for a Hash key sent with arguments", () => {
    expect(() => rbFSend({ a: 5 }, "a", 1)).toThrow(NoMethodError);
  });

  it("answers an OBJECT_METHOD_TABLE entry added after a cached miss", () => {
    const widget = new (class Widget {})();
    expect(rbObjRespondTo(widget, "lateProbe")).toBe(false);
    (OBJECT_METHOD_TABLE as Record<string, () => string>).lateProbe = () => "late";
    try {
      expect(rbObjRespondTo(widget, "lateProbe")).toBe(true);
    } finally {
      delete OBJECT_METHOD_TABLE.lateProbe;
    }
  });

  it("answers Integer#odd? and #even? as send dispatches them", () => {
    expect(rbObjRespondTo(3, "isOdd")).toBe(true);
    expect(rbFSend(3, "isOdd")).toBe(true);
    expect(rbObjRespondTo(1.5, "isOdd")).toBe(false);
  });

  it("answers Numeric#to_f and #to_i, a boxed Float included", () => {
    for (const num of [3, 1.5, 4n, Object(1.0) as number]) {
      expect(rbObjRespondTo(num, "toF")).toBe(true);
      expect(rbObjRespondTo(num, "toI")).toBe(true);
    }
    expect(rbFSend(1.5, "toI")).toBe(1);
    expect(rbObjRespondTo(true, "toF")).toBe(false);
    expect(rbFSend(Object(Infinity), "isInfinite")).toBe(1);
  });

  it("answers NilClass's own methods for nil", () => {
    expect(rbObjRespondTo(null, "toF")).toBe(true);
    expect(rbObjRespondTo(null, "toI")).toBe(true);
    expect(rbFSend(null, "toF")).toBe(0);
    expect(rbObjRespondTo(null, "upcase")).toBe(false);
  });
});

describe("to_yaml and undef_method", () => {
  it("answers respond_to?(:to_yaml) until a class undefines it", () => {
    class Plain {}
    class Undefined {}
    expect(rbModMethodDefined(Undefined, "toYaml")).toBe(true);
    rbModUndefMethod(Undefined, "toYaml");
    expect(rbModMethodDefined(Undefined, "toYaml")).toBe(false);
    expect(rbObjRespondTo(new Undefined(), "toYaml")).toBe(false);
    expect(rbObjRespondTo(new (class extends Undefined {})(), "toYaml")).toBe(false);
    expect(rbObjRespondTo(new Plain(), "toYaml")).toBe(true);
    expect(rbObjRespondTo("text", "toYaml")).toBe(true);
    class Redefined extends Undefined {
      toYaml(): string {
        return "";
      }
    }
    expect(rbObjRespondTo(new Redefined(), "toYaml")).toBe(true);
    expect(rbModMethodDefined(Plain, "toYaml", false)).toBe(false);
    expect(rbModMethodDefined(Redefined, "toYaml", false)).toBe(true);
    Object.defineProperty(Undefined.prototype, "toYaml", {
      value: () => "restored",
      configurable: true,
    });
    expect(rbObjRespondTo(new Undefined(), "toYaml")).toBe(true);
  });

  it("rbObjRespondTo raises when an overridden respond_to? answers a promise", async () => {
    const answer = Promise.resolve(true);
    const receiver = { isRespondTo: () => answer };

    expect(() => rbObjRespondTo(receiver, "fast")).toThrow(TypeError);
    expect(await answer).toBe(true);
  });

  it("rbObjRespondTo hands a rejecting promise to a thread that reports it", async () => {
    const answer = Promise.reject(new Error("checkout timed out"));
    const receiver = { isRespondTo: () => answer };

    let error: { cause: { join(): Promise<unknown> } } | undefined;
    try {
      rbObjRespondTo(receiver, "fast");
    } catch (e) {
      error = e as typeof error;
    }

    await expect(error!.cause.join()).rejects.toThrow("checkout timed out");
  });
});
