import { describe, expect, it } from "vitest";
import { JSON } from "../lib/json.js";
import { Marshal } from "../lib/marshal.js";
import { sort, toH } from "../lib/array.js";
import { cmp } from "../lib/comparable.js";
import { Hash } from "../lib/hash.js";
import { rbObjIsKindOf } from "../lib/include.js";
import { rbPlus, toF, toI } from "../lib/numeric.js";
import {
  rbCString,
  rbCSymbol,
  rbFSend,
  rbInspect,
  rbObjAsString,
  rbObjClass,
  rbObjRespondTo,
  toS,
  toSym,
} from "../lib/object.js";
import { rbEql, rbEqual } from "../lib/rb-equal.js";
import { rbHash } from "../lib/rb-hash.js";
import { isSymbol, rbMethodName, stringToSym } from "../lib/symbol.js";
import { YAML } from "../lib/yaml.js";

describe("the empty Symbol", () => {
  it("has no spelling, a lone colon being the String", () => {
    expect(isSymbol(":")).toBe(false);
    expect(isSymbol(":a")).toBe(true);
  });

  it("is a lone colon from every builder that is handed an empty name", () => {
    expect(stringToSym("")).toBe(":");
    expect(rbFSend("", "intern")).toBe(":");
    expect(rbFSend("", "toSym")).toBe(":");
    expect([...(JSON.parse('{"":1}', { symbolizeNames: true }) as Map<symbol, number>)]).toEqual([
      [Symbol.for(""), 1],
    ]);
    expect([...(YAML.load('"": 1', { symbolizeNames: true }) as Map<symbol, number>)]).toEqual([
      [Symbol.for(""), 1],
    ]);
    expect(YAML.unsafeLoad('--- :""')).toBe(Symbol.for(""));
    expect(Marshal.load("\x04\b[\x07:\x00;\x00")).toEqual([Symbol.for(""), Symbol.for("")]);
  });
});

describe("rbMethodName", () => {
  it("inverts the predicate, bang, operator and camelCase spellings", () => {
    expect(rbMethodName("isEmpty")).toBe("empty?");
    expect(rbMethodName("saveBang")).toBe("save!");
    expect(rbMethodName("plus")).toBe("+");
    expect(rbMethodName("equals")).toBe("==");
    expect(rbMethodName("toS")).toBe("to_s");
    expect(rbMethodName("fooBar")).toBe("foo_bar");
    expect(rbMethodName("hasKey")).toBe("has_key?");
    expect(rbMethodName("hasActiveConnections")).toBe("active_connections?");
    expect(rbMethodName("supportsDdlTransactions")).toBe("supports_ddl_transactions?");
  });
});

describe("stringToSym", () => {
  it("puts a colon in front of every String, one that starts with a colon included", () => {
    expect(stringToSym("too_short")).toBe(":too_short");
    expect(stringToSym(":too_short")).toBe("::too_short");
    expect(rbInspect(stringToSym(":Any"))).toBe(':":Any"');
  });

  it("has no answer for nil, which defines no to_sym", () => {
    expect(() => stringToSym(undefined as unknown as string)).toThrow(TypeError);
  });
});

describe("a JS symbol in a data position", () => {
  const sym = Symbol.for("a b");

  it("is an instance of Symbol and not of String", () => {
    expect(rbObjClass(sym)).toBe(rbCSymbol);
    expect(rbObjIsKindOf(sym, rbCSymbol)).toBe(true);
    expect(rbObjIsKindOf(sym, rbCString)).toBe(false);
  });

  it("renders by to_s and by inspect", () => {
    expect(rbInspect(sym)).toBe(':"a b"');
    expect(rbInspect([Symbol.for("a"), Symbol.for("")])).toBe('[:a, :""]');
    expect(toS(sym)).toBe("a b");
    expect(rbObjAsString(sym)).toBe("a b");
    expect(toSym(sym)).toBe(":a b");
  });

  it("answers Symbol's methods and is a method name to send", () => {
    expect(rbFSend("a", Symbol.for("upcase"))).toBe("A");
    expect(rbFSend(Symbol.for("a"), "upcase")).toBe(Symbol.for("A"));
    expect(rbFSend(Symbol.for("a"), "succ")).toBe(Symbol.for("b"));
    expect(rbFSend(Symbol.for("a"), "toS")).toBe("a");
    expect(rbFSend(Symbol.for("abc"), "size")).toBe(3);
    expect(rbObjRespondTo(sym, "toSym")).toBe(true);
    expect(rbObjRespondTo(sym, "toStr")).toBe(false);
    expect(rbObjRespondTo(sym, "gsub")).toBe(false);
    expect(() => rbFSend(sym, "foo")).toThrow("undefined method 'foo' for an instance of Symbol");
  });

  it("is not == the String of its name, and is a Hash key of its own", () => {
    expect(rbEqual(Symbol.for("a"), "a")).toBe(false);
    expect(rbEqual("a", Symbol.for("a"))).toBe(false);
    expect(rbEql(Symbol.for("a"), Symbol.for("a"))).toBe(true);
    expect(rbHash(Symbol.for("a"))).not.toBe(rbHash("a"));
    const hash = new Hash<unknown, number>()
      .set(Symbol.for("a"), 1)
      .set("a", 2)
      .set(Symbol.for("b"), 3);
    expect([...hash]).toEqual([
      [Symbol.for("a"), 1],
      ["a", 2],
      [Symbol.for("b"), 3],
    ]);
    expect(rbInspect(hash)).toBe('{:a=>1, "a"=>2, :b=>3}');
  });

  it("orders by name, and against nothing but a Symbol", () => {
    expect(sort([Symbol.for("b"), Symbol.for("a")])).toEqual([Symbol.for("a"), Symbol.for("b")]);
    expect(cmp(Symbol.for("a"), "a")).toBeNull();
    expect(() => sort([Symbol.for("a"), "b"])).toThrow("comparison of Symbol with String failed");
    expect(() => sort(["a", Symbol.for("b")])).toThrow("comparison of String with :b failed");
  });

  it("has no numeric conversion", () => {
    expect(() => toI(sym)).toThrow("undefined method 'to_i' for an instance of Symbol");
    expect(() => toF(sym)).toThrow("undefined method 'to_f' for an instance of Symbol");
    expect(() => rbPlus(1, Symbol.for("a"))).toThrow(":a can't be coerced into Integer");
  });

  it("is not a trails brand on a plain object", () => {
    const branded = { a: 1, [Symbol.for("@blazetrails/brand")]: 2, [Symbol.iterator]: 3 };
    expect(rbInspect(branded)).toBe('{"a"=>1}');
    expect(JSON.generate(branded)).toBe('{"a":1}');
  });

  it("dumps a String as a String whatever it starts with", () => {
    for (const value of [":)", "::Alpha", ":a", Symbol.for(":)"), Symbol.for("a")]) {
      expect(Marshal.load(Marshal.dump(value))).toBe(value);
    }
  });
});

describe("a string that starts with a colon, at a dispatcher that takes any value", () => {
  it("is a String and never a Symbol", () => {
    expect(rbObjIsKindOf(":x", rbCString)).toBe(true);
    expect(rbObjIsKindOf(":x", rbCSymbol)).toBe(false);
    expect(rbObjClass(":x")).toBe(rbCString);
  });

  it("answers its own text and converts as String#to_i and String#to_f do", () => {
    expect(toS(":x")).toBe(":x");
    expect(rbObjAsString(":x")).toBe(":x");
    expect(toI(":5")).toBe(0);
    expect(Number(toF(":5"))).toBe(0);
  });

  it("keeps its colon as a key of generated JSON", () => {
    const hash = toH<unknown, unknown>([
      [":a", 1],
      [Symbol.for("b"), 2],
    ]);
    expect(JSON.generate(hash)).toBe('{":a":1,"b":2}');
  });
});
