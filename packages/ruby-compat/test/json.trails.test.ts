import { describe, it, expect } from "vitest";
import { Hash } from "../lib/hash.js";
import { JSON } from "../lib/json.js";
import { TypeError } from "../lib/type-error.js";
import { SystemStackError } from "../lib/exception.js";

describe("JSON.parse", () => {
  it("parses a string source", () => {
    expect(JSON.parse('{"p":"café"}')).toEqual({ p: "café" });
  });

  it("reads a source held as its bytes as UTF-8", () => {
    expect(JSON.parse(new TextEncoder().encode('{"p":"café"}'))).toEqual({ p: "café" });
  });

  it("raises TypeError for a source that is not a String", () => {
    expect(() => JSON.parse(42 as never)).toThrow(TypeError);
  });

  it("raises SyntaxError for a malformed source", () => {
    expect(() => JSON.parse("not json")).toThrow(JSON.ParserError);
  });

  it("raises SyntaxError for a byte source that is not valid UTF-8", () => {
    expect(() => JSON.parse(Uint8Array.of(0x22, 0xff, 0x22))).toThrow(JSON.ParserError);
  });
});

describe("JSON.parse options", () => {
  it("parses an object into a Hash with Symbol names, frozen", () => {
    const parsed = JSON.parse('{"en":{"foo":["bar"]}}', { symbolizeNames: true, freeze: true });
    expect(parsed).toBeInstanceOf(Hash);
    const en = (parsed as Hash<unknown, Hash<unknown, unknown>>).get(Symbol.for("en"))!;
    expect(en.get(Symbol.for("foo"))).toEqual(["bar"]);
    expect(en.isFrozen()).toBe(true);
    expect(Object.isFrozen(en.get(Symbol.for("foo")))).toBe(true);
  });

  it("parses every object into a new objectClass instance through its []=", () => {
    const set: [unknown, unknown][] = [];
    class Recording extends Hash<string, unknown> {
      override set(key: string, value: unknown): this {
        set.push([key, value]);
        return super.set(key, value);
      }
    }
    const parsed = JSON.parse('[{"a":{"b":1}}]', { objectClass: Recording }) as Recording[];
    expect(parsed[0]).toBeInstanceOf(Recording);
    expect(parsed[0].get("a")).toBeInstanceOf(Recording);
    expect((parsed[0].get("a") as Recording).get("b")).toBe(1);
    expect(set.map(([key]) => key)).toEqual(["b", "a"]);
  });

  it("names an objectClass instance's keys as Symbols under symbolizeNames", () => {
    const parsed = JSON.parse('{"a":1}', { objectClass: Hash, symbolizeNames: true }) as Hash<
      symbol,
      unknown
    >;
    expect(parsed.get(Symbol.for("a"))).toBe(1);
  });
});

describe("JSON.parse comments", () => {
  it("reads a comment as whitespace, so it cannot join two tokens", async () => {
    const { JSON: RbJSON } = await import("../lib/json.js");
    expect(RbJSON.parse("[1, /* x */ 2] // y\n")).toEqual([1, 2]);
    expect(() => RbJSON.parse("[1/*x*/2]")).toThrow(RbJSON.ParserError);
    expect(() => RbJSON.parse("1/*")).toThrow(RbJSON.ParserError);
  });

  it("raises SyntaxError for a block comment left open", () => {
    expect(() => JSON.parse("[1 /* x ]")).toThrow(JSON.ParserError);
  });

  it("raises SyntaxError for a line comment with no closing newline", () => {
    expect(() => JSON.parse("1 // x")).toThrow(JSON.ParserError);
  });

  it("takes quirksMode without parsing an object into a Hash", () => {
    expect(JSON.parse('{"a":1}', { quirksMode: true })).toEqual({ a: 1 });
  });
});

describe("JSON.prettyGenerate", () => {
  it("answers as MRI's json 2.7.2 does", () => {
    expect(JSON.prettyGenerate({ a: {}, b: [1, { c: [] }], d: "x" })).toBe(
      '{\n  "a": {\n  },\n  "b": [\n    1,\n    {\n      "c": [\n\n      ]\n    }\n  ],\n  "d": "x"\n}',
    );
    expect(JSON.prettyGenerate({ e: "1", f: { g: {} } }, { indent: "  ", objectNl: "\n  " })).toBe(
      '{\n    "e": "1",\n    "f": {\n      "g": {\n      }\n    }\n  }',
    );
  });
});

describe("JSON.dump", () => {
  it("writes NaN and Infinity, which generate raises for", () => {
    expect(JSON.dump([NaN, -Infinity])).toBe("[NaN,-Infinity]");
    expect(() => JSON.generate([NaN])).toThrow(JSON.GeneratorError);
  });

  it("has no nesting limit", () => {
    let nested: unknown[] = [];
    for (let i = 0; i < 150; i++) nested = [nested];
    expect(JSON.dump(nested)).toBe("[".repeat(151) + "]".repeat(151));
    expect(() => JSON.generate(nested)).toThrow(JSON.NestingError);
  });

  it("writes nil for a member that holds undefined", () => {
    expect(JSON.dump({ a: undefined, b: null })).toBe('{"a":null,"b":null}');
    expect(JSON.dump(undefined)).toBe("null");
  });

  it("writes an object with no to_json as its to_s, and an exception as its message", () => {
    class Dto {
      a = 1;
    }
    expect(JSON.dump({ x: new Dto() })).toMatch(/^\{"x":"#<Dto:0x[0-9a-f]{16}>"\}$/);
    expect(JSON.dump({ x: new TypeError("boom") })).toBe('{"x":"boom"}');
  });

  it("writes a Map as an object", () => {
    expect(JSON.dump(new Map([["a", new Map([["b", 1]])]]))).toBe('{"a":{"b":1}}');
  });

  it("raises GeneratorError for bytes that are not valid UTF-8", () => {
    expect(JSON.dump(Uint8Array.of(0x68, 0x69))).toBe('"hi"');
    expect(() => JSON.dump({ x: Uint8Array.of(0xff) })).toThrow(JSON.GeneratorError);
  });
});

describe("JSON::Fragment", () => {
  it("writes its json verbatim from generate and from a Coder", () => {
    const fragment = new JSON.Fragment('{"a":[1,2]}');
    expect(JSON.generate([fragment])).toBe('[{"a":[1,2]}]');
    expect(new JSON.Coder().dump({ x: fragment })).toBe('{"x":{"a":[1,2]}}');
  });

  it("converts a to_str argument and raises TypeError for anything else", () => {
    expect(new JSON.Fragment({ toStr: () => "1" }).json).toBe("1");
    expect(() => new JSON.Fragment(1)).toThrow(TypeError);
  });

  it("writes a subclass's json from the non-strict generate", () => {
    class F extends JSON.Fragment {}
    expect(JSON.generate([new F("true")])).toBe("[true]");
  });
});

describe("JSON::Coder", () => {
  it("passes a non-native value and a non-String key through the block", () => {
    const seen: [unknown, boolean][] = [];
    const coder = new JSON.Coder((value, isKey) => {
      seen.push([value, isKey]);
      return isKey ? `k${String(value)}` : "obj";
    });
    const key = { k: 1 } as object;
    const value = new (class Thing {})();
    expect(coder.dump(new Map<unknown, unknown>([[key, value]]))).toBe(
      '{"k[object Object]":"obj"}',
    );
    expect(seen).toEqual([
      [key, true],
      [value, false],
    ]);
  });

  it("writes a String object or a byte String the block returns as a String", () => {
    expect(new JSON.Coder(() => new String("hi")).dump([new (class X {})()])).toBe('["hi"]');
    expect(new JSON.Coder(() => new Uint8Array([104, 105])).dump([new (class X {})()])).toBe(
      '["hi"]',
    );
  });

  it("raises GeneratorError without a block, or when the block returns a non-native value", () => {
    const thing = new (class Thing {})();
    expect(() => new JSON.Coder().dump(thing)).toThrow(JSON.GeneratorError);
    expect(() => new JSON.Coder((v) => v).dump(thing)).toThrow(JSON.GeneratorError);
    expect(() => new JSON.Coder(() => 1).dump(new Map([[{}, 1]]))).toThrow(
      "Integer not allowed as object key in JSON",
    );
  });

  it("raises GeneratorError for a non-finite Float the block returns unchanged", () => {
    expect(() => new JSON.Coder((v) => v).dump(NaN)).toThrow("NaN not allowed in JSON");
    expect(new JSON.Coder(() => null).dump([Infinity])).toBe("[null]");
  });

  it("raises NestingError past max_nesting", () => {
    const a: unknown[] = [];
    a.push(a);
    expect(() => new JSON.Coder().dump(a)).toThrow(
      "nesting of 100 is too deep. Did you try to serialize objects with circular references?",
    );
  });
});

describe("SystemStackError", () => {
  it("is raised with Ruby's message and matches a V8 stack overflow", () => {
    expect(new SystemStackError().message).toBe("stack level too deep");
    const overflow = (): number => overflow() + 1;
    expect(overflow).toThrow(SystemStackError);
  });
});

describe("JSON::Coder invalid UTF-8", () => {
  it("raises GeneratorError for a byte String that is not valid UTF-8", () => {
    expect(() => new JSON.Coder(() => new Uint8Array([0xff])).dump([new (class X {})()])).toThrow(
      "source sequence is illegal/malformed utf-8",
    );
  });
});

describe("JSON.parse bignum", () => {
  it("parses an integer past 2**53 as an exact bigint", () => {
    expect(JSON.parse('{"id":9007199254740993}')).toEqual({ id: 9007199254740993n });
    expect(JSON.parse("[-90071992547409930, 1.5e300, 3]")).toEqual([
      -90071992547409930n,
      1.5e300,
      3,
    ]);
  });
});

describe("JSON.parse strings", () => {
  it("ends a string at the first quote an even number of backslashes precedes", () => {
    expect(JSON.parse('["\\\\", /* x */ "a\\"//b", 1]')).toEqual(["\\", 'a"//b', 1]);
    expect(JSON.parse('["\\\\\\"[/*", 2]')).toEqual(['\\"[/*', 2]);
  });

  it("keeps a long run of digits inside a string, beside a bignum", () => {
    expect(JSON.parse('["9007199254740993", 9007199254740993]')).toEqual([
      "9007199254740993",
      9007199254740993n,
    ]);
  });

  it("raises ParserError for a string left open", () => {
    expect(() => JSON.parse('["abc')).toThrow(JSON.ParserError);
    expect(() => JSON.parse('"abc\\"')).toThrow(JSON.ParserError);
  });
});

describe("JSON.generate of a Hash", () => {
  const hash = () =>
    new Hash<unknown, unknown>().set("1", "a").set(0, [new Hash().set("b", 1).set("2", 2)]);

  it("writes the pairs in insertion order, integer-like keys included", () => {
    expect(JSON.generate(hash())).toBe('{"1":"a","0":[{"b":1,"2":2}]}');
    expect(JSON.generate({ hash: hash() })).toBe('{"hash":{"1":"a","0":[{"b":1,"2":2}]}}');
    expect(JSON.prettyGenerate(new Hash<unknown, unknown>().set("1", 1).set("0", 0))).toBe(
      '{\n  "1": 1,\n  "0": 0\n}',
    );
  });

  it("writes an empty Hash", () => {
    expect(JSON.generate(new Hash())).toBe("{}");
  });

  it("is a plain object for a caller's own options", () => {
    expect(new Hash().set("a", 1).toJSON({ escape: false })).not.toBeInstanceOf(Hash);
    expect(new Hash().set("a", 1).toJSON({ escape: false })).toEqual({ a: 1 });
  });
});

describe("JSON.generate of a Hash key", () => {
  it("writes the key's to_s, which for nil is empty", () => {
    const hash = new Hash<unknown, unknown>();
    hash.set(null, 1).set(false, 2).set(3, 3).set(Symbol.for("b"), 4);
    expect(JSON.generate([hash])).toBe('[{"":1,"false":2,"3":3,"b":4}]');
    expect(JSON.prettyGenerate(new Hash<unknown, unknown>().set(null, 1))).toBe('{\n  "": 1\n}');
  });
});

describe("JSON.generate of a Float", () => {
  it("spells it as fpconv_dtoa does", () => {
    expect(JSON.generate([1e-5, 1e-7, 5e-324])).toBe("[0.00001,0.0000001,5e-324]");
    expect(JSON.generate([1e20, 1e21, 1.5e300])).toBe("[1e+20,1e+21,1.5e+300]");
    expect(JSON.generate([0.1, -2.5, 123.456, -0])).toBe("[0.1,-2.5,123.456,-0.0]");
    expect(JSON.generate([new Number(100), 1.25e-12])).toBe("[100.0,1.25e-12]");
    expect(new JSON.Coder().dump([1e-5, 1e21])).toBe("[0.00001,1e+21]");
  });
});
