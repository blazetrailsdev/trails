import "@blazetrails/date";
import type {} from "@blazetrails/vitest-matchers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Hashie } from "../lib/hashie.js";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { extend } from "@blazetrails/ruby-compat/include";
import { KeyError } from "@blazetrails/ruby-compat/key-error";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { Psych } from "@blazetrails/ruby-compat/psych";

function hashOf<H extends Map<unknown, unknown>>(hash: H, entries: [unknown, unknown][]): H {
  entries.forEach(([key, value]) => hash.set(key, value));
  return hash;
}

describe("Hashie::Mash", () => {
  let subject: InstanceType<typeof Hashie.Mash>;
  let originalLogger: Logger;

  beforeEach(() => {
    subject = new Hashie.Mash();
    originalLogger = Hashie.logger;
    Hashie.logger = new Logger(new StringIO());
  });

  afterEach(() => {
    Hashie.logger = originalLogger;
  });

  it("inherits from Hash", () => {
    expect(subject).toBeInstanceOf(Hash);
  });

  it("sets hash values through method= calls", () => {
    subject.test = "abc";
    expect(subject.get("test")).toBe("abc");
  });

  it("retrieves set values through method calls", () => {
    subject.set("test", "abc");
    expect(subject.test).toBe("abc");
  });

  it("retrieves set values through blocks", () => {
    subject.set("test", "abc");
    let value = null;
    subject.get("test", (v) => (value = v));
    expect(value).toBe("abc");
  });

  it("retrieves set values through blocks with method calls", () => {
    subject.set("test", "abc");
    let value = null;
    subject.customReader("test", (v) => (value = v));
    expect(value).toBe("abc");
  });

  it("tests for already set values when passed a ? method", () => {
    expect(subject.isTest).toBeFalsy();
    subject.test = "abc";
    expect(subject.isTest).toBeTruthy();
  });

  it("returns false on a ? method if a value has been set to nil or false", () => {
    subject.test = null;
    expect(subject.isTest).toBeFalsy();
    subject.test = false;
    expect(subject.isTest).toBeFalsy();
  });

  it("makes all [] and []= into strings for consistency", () => {
    subject.set("abc", 123);
    expect(subject.isKey("abc")).toBeTruthy();
    expect(subject.get("abc")).toBe(123);
  });

  it("has a to_s that is identical to its inspect", () => {
    subject.abc = 123;
    expect(subject.toString()).toBe(subject.inspect());
  });

  it("returns nil instead of raising an error for attribute-esque method calls", () => {
    expect(subject.abc).toBeNull();
  });

  it("returns the default value if set like Hash", () => {
    subject.setDefault(123);
    expect(subject.abc).toBe(123);
  });

  it("gracefully handles being accessed with arguments", () => {
    expect(subject.methodMissing("abc", "foobar")).toBeNull();
    subject.abc = 123;
    expect(subject.methodMissing("abc", "foobar")).toBe(123);
  });

  it("maintains indifferent access when nested", () => {
    subject.set(":a", { ":b": "c" });
    expect(subject.get(":a").get(":b")).toBe("c");
    expect(subject.get(":a").get("b")).toBe("c");
  });

  it("returns a Hashie::Mash when passed a bang method to a nonexistent key", () => {
    expect(subject.abcBang).toBeInstanceOf(Hashie.Mash);
  });

  it("returns the existing value when passed a bang method for an existing key", () => {
    subject.name = "Bob";
    expect(subject.nameBang).toBe("Bob");
  });

  it("returns a Hashie::Mash when passed an under bang method to a nonexistent key", () => {
    expect(subject.abc_).toBeInstanceOf(Hashie.Mash);
  });

  it("returns the existing value when passed an under bang method for an existing key", () => {
    subject.name = "Bob";
    expect(subject.name_).toBe("Bob");
  });

  it("#initializing_reader returns a Hashie::Mash when passed a non-existent key", () => {
    expect(subject.initializingReader(":abc")).toBeInstanceOf(Hashie.Mash);
  });

  it("allows for multi-level assignment through bang methods", () => {
    subject.authorBang.name = "Michael Bleigh";
    expect(subject.author).toEqualRuby(new Hashie.Mash({ name: "Michael Bleigh" }));
    subject.authorBang.websiteBang.url = "http://www.mbleigh.com/";
    expect(subject.author.website).toEqualRuby(new Hashie.Mash({ url: "http://www.mbleigh.com/" }));
  });

  it("allows for multi-level under bang testing", () => {
    expect(subject.author_.website_.url).toBeNull();
    expect(subject.author_.website_.isUrl).toBe(false);
    expect(subject.author).toBeNull();
  });

  it("does not call super if id is not a key", () => {
    expect(subject.id).toBeNull();
  });

  it("returns the value if id is a key", () => {
    subject.id = "Steve";
    expect(subject.id).toBe("Steve");
  });

  it("does not call super if type is not a key", () => {
    expect(subject.type).toBeNull();
  });

  it("returns the value if type is a key", () => {
    subject.type = "Steve";
    expect(subject.type).toBe("Steve");
  });

  describe(".load(filename, options = {})", () => {
    describe("if the file exists", () => {
      // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
      it.skip("return a Mash from a file", () => {});

      // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
      it.skip("freeze the attributes", () => {});
    });

    describe("if the files does not exists", () => {
      // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
      it.skip("raise an ArgumentError", () => {});
    });

    describe("if the file is passed as Pathname", () => {
      // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
      it.skip("return a Mash from a file", () => {});
    });

    describe("results are cached", () => {
      // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
      it.skip("cache the loaded yml file", () => {});
    });

    describe("when the file has aliases in it", () => {
      // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
      it.skip("can use the aliases and does not raise an error", () => {});

      // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
      it.skip("can override the value of aliases", () => {});
    });

    // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
    it.skip("continues to evaluate ERB with the default parser", () => {});

    describe("when the file has symbols", () => {
      // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
      it.skip("can override the value of permitted_classes", () => {});

      // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
      it.skip("uses defaults for permitted_classes", () => {});

      // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
      it.skip("can override the value of permitted_symbols", () => {});

      // PERMANENT-SKIP: packages/hashie/CLAUDE.md, "`Mash.load` and `Mash#with_accessors!` are not ported".
      it.skip("raises an error on insufficient permitted_symbols", () => {});
    });
  });

  describe("#respond_to?", () => {
    let subject: InstanceType<typeof Hashie.Mash>;
    beforeEach(() => {
      subject = new Hashie.Mash({ abc: "def" });
    });

    it("responds to a normal method", () => {
      expect(subject).toRespondTo("isKey");
    });

    it("responds to a set key", () => {
      expect(subject).toRespondTo("abc");
      expect(rbObjMethod(subject, "abc")).not.toBeNull();
    });

    it("responds to a set key with a suffix", () => {
      ["=", "?", "!", "_"].forEach((suffix) => {
        expect(subject).toRespondTo(`abc${suffix}`);
      });
    });

    it("is able to access the suffixed key as a method", () => {
      ["=", "?", "!", "_"].forEach((suffix) => {
        expect(rbObjMethod(subject, `abc${suffix}`)).not.toBeNull();
      });
    });

    it("responds to an unknown key with a suffix", () => {
      ["=", "?", "!", "_"].forEach((suffix) => {
        expect(subject).toRespondTo(`xyz${suffix}`);
      });
    });

    it("is able to access an unknown suffixed key as a method", () => {
      ["=", "?", "!", "_"].forEach((suffix) => {
        expect(rbObjMethod(subject, `xyz${suffix}`)).not.toBeNull();
      });
    });

    it("does not respond to an unknown key without a suffix", () => {
      expect(subject).not.toRespondTo("xyz");
      expect(() => rbObjMethod(subject, "xyz")).toThrow(NameError);
    });
  });

  describe("accessing a key that is itself suffixed", () => {
    it("reads a key literally ending in ? via the method accessor", () => {
      const mash = new Hashie.Mash({ "foo?": "literal" });
      expect(mash.isFoo).toBe("literal");
    });

    it("ignores a write and returns the literal value when the key ends in =", () => {
      const mash = new Hashie.Mash({ "foo=": "literal" });
      mash.foo = "ignored";
      expect(mash.get("foo=")).toBe("literal");
    });

    it("reads a key literally ending in ! via the method accessor", () => {
      const mash = new Hashie.Mash({ "foo!": "literal" });
      expect(mash.fooBang).toBe("literal");
    });

    it("reads a key literally ending in _ via the method accessor", () => {
      const mash = new Hashie.Mash({ foo_: "literal" });
      expect(mash.foo_).toBe("literal");
    });
  });

  describe("#prefix_method?", () => {
    let subject: InstanceType<typeof Hashie.Mash>;
    beforeEach(() => {
      subject = new Hashie.Mash({ abc: "def" });
    });

    it("is true for a set key with an allowed suffix", () => {
      expect(subject.isPrefixMethod("abc?")).toBe(true);
    });

    it("is false for an unset key with an allowed suffix", () => {
      expect(subject.isPrefixMethod("xyz?")).toBe(false);
    });
  });

  describe("#extractable_options?", () => {
    it("is true, playing nice with ActiveSupport Array#extract_options!", () => {
      expect(new Hashie.Mash().isExtractableOptions()).toBe(true);
    });
  });

  describe("#initialize", () => {
    it("converts an existing hash to a Hashie::Mash", () => {
      const converted = new Hashie.Mash({ abc: 123, name: "Bob" });
      expect(converted.abc).toBe(123);
      expect(converted.name).toBe("Bob");
    });

    it("converts hashes recursively into Hashie::Mashes", () => {
      const converted = new Hashie.Mash({ a: { b: 1, c: { d: 23 } } });
      expect(converted.a).toBeInstanceOf(Hashie.Mash);
      expect(converted.a.b).toBe(1);
      expect(converted.a.c.d).toBe(23);
    });

    it("converts hashes in arrays into Hashie::Mashes", () => {
      const converted = new Hashie.Mash({ a: [{ b: 12 }, 23] });
      expect(converted.a[0].b).toBe(12);
      expect(converted.a.at(-1)).toBe(23);
    });

    it("copies frozen nested arrays while retaining Hashie array behavior", () => {
      const hash = Object.freeze({ b: 12 });
      const nested = Object.freeze([hash, 23]);
      const source = Object.freeze([nested, Object.freeze([])]);
      const converted = new Hashie.Mash({ a: source }).a;

      expect(converted).toBeExactInstanceOf(Hashie.Array);
      expect(converted[0]).toBeExactInstanceOf(Hashie.Array);
      expect(converted.at(-1)).toBeExactInstanceOf(Hashie.Array);
      expect(converted.dig("0", "0").b).toBe(12);
      converted[0][0].b = 42;
      converted[0].push(24);
      expect(source).toEqual([[{ b: 12 }, 23], []]);
    });

    it("converts array subclasses to independent Hashie arrays on assignment", () => {
      const source = Object.freeze(
        class extends globalThis.Array {}.from([Object.freeze({ b: 12 })]),
      );
      const converted = new Hashie.Mash();
      converted.a = source;

      expect(converted.a).toBeExactInstanceOf(Hashie.Array);
      expect(converted.a[0]).toBeInstanceOf(Hashie.Mash);
      converted.a.push(23);
      expect(source.length).toBe(1);
    });

    it("converts an existing Hashie::Mash into a Hashie::Mash", () => {
      const initial = new Hashie.Mash({ name: "randy", address: { state: "TX" } });
      const copy = new Hashie.Mash(initial);
      expect(initial.name).toBe(copy.name);
      expect(initial).not.toBe(copy);
      expect(copy.address.state).toBe("TX");
      copy.address.state = "MI";
      expect(initial.address.state).toBe("TX");
      expect(copy.address).not.toBe(initial.address);
    });

    it("accepts a default block", () => {
      const initial = new Hashie.Mash(null, null, (h, i) => h.set(i, []));
      expect(initial.defaultProc()).not.toBeNull();
      expect(initial.default()).toBeNil();
      expect(initial.test).toEqual([]);
      expect(initial.isTest).toBeRubyTruthy();
    });

    it("allows propagation of a default block", () => {
      const h = new Hashie.Mash(null, null, (mash, key) =>
        mash.set(key, new (mash.constructor as typeof Hashie.Mash)(null, null, mash.defaultProc())),
      );
      expect(() => h.get(":x").get(":y").set(":z", ":xyz")).not.toThrow();
      expect(h.x.y.z).toBe(":xyz");
      expect(h.get(":x").get(":y").get(":z")).toBe(":xyz");
    });

    it("allows assignment of an empty array in a default block", () => {
      const initial = new Hashie.Mash(null, null, (h, k) => h.set(k, []));
      initial.hello.push(100);
      expect(initial.hello).toEqual([100]);
      initial.get("hi").push(100);
      expect(initial.get("hi")).toEqual([100]);
    });

    it("allows assignment of a non-empty array in a default block", () => {
      const initial = new Hashie.Mash(null, null, (h, k) => h.set(k, [100]));
      initial.hello.push(200);
      expect(initial.hello).toEqual([100, 200]);
      initial.get("hi").push(200);
      expect(initial.get("hi")).toEqual([100, 200]);
    });

    it("allows assignment of an empty hash in a default block", () => {
      const initial = new Hashie.Mash(null, null, (h, k) => h.set(k, {}));
      initial.hello.set(":a", 100);
      expect(initial.hello).toEqualRuby(new Hashie.Mash({ a: 100 }));
      initial.get(":hi").set(":a", 100);
      expect(initial.get(":hi")).toEqualRuby(new Hashie.Mash({ a: 100 }));
    });

    it("allows assignment of a non-empty hash in a default block", () => {
      const initial = new Hashie.Mash(null, null, (h, k) => h.set(k, { a: 100 }));
      initial.hello.set(":b", 200);
      expect(initial.hello).toEqualRuby(new Hashie.Mash({ a: 100, b: 200 }));
      initial.get(":hi").set(":b", 200);
      expect(initial.get(":hi")).toEqualRuby(new Hashie.Mash({ a: 100, b: 200 }));
    });

    it("converts Hashie::Mashes within Arrays back to Hashes", () => {
      const initialHash = { a: [{ b: 12, c: [{ d: 50, e: 51 }] }, 23] };
      const converted = new Hashie.Mash(initialHash);
      const first = (converted.toHash().get("a") as unknown[])[0] as Hash<unknown, unknown>;
      expect(first).not.toBeInstanceOf(Hashie.Mash);
      expect(first).toBeInstanceOf(Hash);
      expect((first.get("c") as unknown[])[0]).not.toBeInstanceOf(Hashie.Mash);
    });

    it("only stringifies keys which can be converted to symbols", () => {
      const initialHash = hashOf(new Hash<unknown, unknown>(), [
        [1, "a"],
        [["b"], 2],
        ["c", 3],
        [":d", 4],
      ]);
      const converted = new Hashie.Mash(initialHash);
      expect(converted).toEqualRuby(
        hashOf(new Hash<unknown, unknown>(), [
          [1, "a"],
          [["b"], 2],
          ["c", 3],
          ["d", 4],
        ]),
      );
    });

    it("preserves keys which cannot be converted to symbols", () => {
      const initialHash = hashOf(new Hash<unknown, unknown>(), [
        [1, "a"],
        ["1", "b"],
        [":1", "c"],
      ]);
      const converted = new Hashie.Mash(initialHash);
      expect(converted).toEqualRuby(
        hashOf(new Hash<unknown, unknown>(), [
          [1, "a"],
          ["1", "c"],
        ]),
      );
    });
  });

  describe("#dup", () => {
    // PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose" (`GC.stat`)
    it.skip("allocates no more than building the copy with new", () => {});
  });

  describe("symbol keys", () => {
    it("address the same entries as their string names", () => {
      const mash = new Hashie.Mash();
      mash.set(":abc", 1);
      expect(mash.keys()).toEqual(["abc"]);
      expect(mash.get("abc")).toBe(1);
      expect(mash.isKey(":abc")).toBe(true);
      expect(mash.fetch(":abc")).toBe(1);
      expect(mash.valuesAt(":abc")).toEqual([1]);
      expect(mash.delete(":abc")).toBe(1);
      expect(mash).toBeEmpty();
    });

    // PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose" (`GC.stat`)
    it.skip("are read without allocating a string", () => {});
  });

  describe("#fetch", () => {
    let mash: InstanceType<typeof Hashie.Mash>;
    beforeEach(() => {
      mash = new Hashie.Mash({ one: 1, other: false });
    });

    describe("when key exists", () => {
      it("returns the value", () => {
        expect(mash.fetch(":one")).toBe(1);
      });

      it("returns the value even if the value is falsy", () => {
        expect(mash.fetch(":other")).toBe(false);
      });

      describe("when key has other than original but acceptable type", () => {
        it("returns the value", () => {
          expect(mash.fetch("one")).toBe(1);
        });
      });
    });

    describe("when key does not exist", () => {
      it("raises KeyError", () => {
        expect(() => mash.fetch(":two")).toThrow(KeyError);
      });

      describe("with default value given", () => {
        it("returns default value", () => {
          expect(mash.fetch(":two", 8)).toBe(8);
        });

        it("returns default value even if it is falsy", () => {
          expect(mash.fetch(":two", false)).toBe(false);
        });
      });

      describe("with block given", () => {
        it("returns default value", () => {
          expect(mash.fetch(":two", "block default value")).toBe("block default value");
        });
      });
    });
  });

  describe("#to_hash", () => {
    let mash: InstanceType<typeof Hashie.Mash>;
    beforeEach(() => {
      mash = new Hashie.Mash({ outer: { inner: 42 }, testing: [1, 2, 3] });
    });

    it("returns a standard Hash", () => {
      expect(mash.toHash()).toBeInstanceOf(Hash);
    });

    it("includes all keys", () => {
      expect(mash.toHash().keys()).toEqual(["outer", "testing"]);
    });

    it("converts keys to symbols when symbolize_keys option is true", () => {
      expect(mash.toHash({ symbolizeKeys: true }).keys()).toContain(":outer");
      expect(mash.toHash({ symbolizeKeys: true }).keys()).not.toContain("outer");
    });

    it("leaves keys as strings when symbolize_keys option is false", () => {
      expect(mash.toHash({ symbolizeKeys: false }).keys()).toContain("outer");
      expect(mash.toHash({ symbolizeKeys: false }).keys()).not.toContain(":outer");
    });

    it("symbolizes keys recursively", () => {
      const outer = mash.toHash({ symbolizeKeys: true }).get(":outer") as Hash<unknown, unknown>;
      expect(outer.keys()).toContain(":inner");
      expect(outer.keys()).not.toContain("inner");
    });
  });

  describe("#stringify_keys", () => {
    it("turns all keys into strings recursively", () => {
      const hash = Hashie.Mash.get(
        hashOf(new Hash<unknown, unknown>(), [
          [":a", "hey"],
          [123, hashOf(new Hash<unknown, unknown>(), [[345, "hey"]])],
        ]),
      );
      hash.stringifyKeysBang();
      expect(hash).toEqualRuby(
        hashOf(new Hashie.Hash<unknown, unknown>(), [
          ["a", "hey"],
          ["123", hashOf(new Hash(), [["345", "hey"]])],
        ]),
      );
    });
  });

  describe("#values_at", () => {
    let mash: InstanceType<typeof Hashie.Mash>;
    beforeEach(() => {
      mash = new Hashie.Mash(
        hashOf(new Hash<unknown, unknown>(), [
          ["key_one", 1],
          [":key_two", 2],
        ]),
      );
    });

    describe("when the original type is given", () => {
      it("returns the values", () => {
        expect(mash.valuesAt("key_one", ":key_two")).toEqual([1, 2]);
      });
    });

    describe("when a different, but acceptable type is given", () => {
      it("returns the values", () => {
        expect(mash.valuesAt(":key_one", "key_two")).toEqual([1, 2]);
      });
    });

    describe("when a key is given that is not in the Mash", () => {
      it("returns nil for that value", () => {
        expect(mash.valuesAt("key_one", ":key_three")).toEqual([1, null]);
      });
    });
  });

  describe("#to_module(mash_method_name)", () => {
    let mash: InstanceType<typeof Hashie.Mash>;
    beforeEach(() => {
      mash = new Hashie.Mash();
    });

    it("defines a settings method on the klass class that extends the module", () => {
      const subject = extend(class {}, mash.toModule()) as unknown as { settings(): unknown };
      expect(subject).toRespondTo("settings");
      expect(subject.settings()).toEqualRuby(mash);
    });

    describe("when a settings_method_name is set", () => {
      const mashMethodName = "config";

      it("defines a settings method on the klass class that extends the module", () => {
        const subject = extend(class {}, mash.toModule(mashMethodName)) as unknown as Record<
          string,
          () => unknown
        >;
        expect(subject).toRespondTo(mashMethodName);
        expect(subject[mashMethodName]()).toEqualRuby(mash);
      });
    });
  });

  describe("#reverse_merge", () => {
    let subject: InstanceType<typeof Hashie.Mash>;
    beforeEach(() => {
      subject = new Hashie.Mash({ a: 1, b: 2 });
    });

    it("unifies strings and symbols", () => {
      expect(subject.reverseMerge(hashOf(new Hash(), [[":a", 2]])).length()).toBe(2);
      expect(subject.reverseMerge({ a: 2 }).length()).toBe(2);
    });

    it("does not overwrite values", () => {
      expect(subject.reverseMerge({ a: 5 }).a).toBe(subject.a);
    });

    describe("when using with subclass", () => {
      it("creates an instance of subclass", () => {
        const subclass = class extends Hashie.Mash {};
        expect(new subclass({ a: 1 }).reverseMerge({ a: 5 })).toBeInstanceOf(subclass);
      });
    });
  });

  describe("#invert", () => {
    let mash: InstanceType<typeof Hashie.Mash>;
    beforeEach(() => {
      mash = new Hashie.Mash({ a: "apple", b: 4 });
    });

    it("returns a Hashie::Mash", () => {
      expect(mash.invert()).toBeInstanceOf(Hashie.Mash);
    });

    it("returns a mash with the keys and values inverted", () => {
      expect(mash.invert()).toEqualRuby(
        hashOf(new Hash<unknown, unknown>(), [
          ["apple", "a"],
          [4, "b"],
        ]),
      );
    });

    describe("when using with subclass", () => {
      it("creates an instance of subclass", () => {
        const subclass = class extends Hashie.Mash {};
        expect(new subclass({ a: 1, b: null }).invert()).toBeInstanceOf(subclass);
      });
    });
  });

  describe("#reject", () => {
    let mash: InstanceType<typeof Hashie.Mash>;
    beforeEach(() => {
      mash = new Hashie.Mash({ a: "apple", b: 4 });
    });

    it("returns a Hashie::Mash", () => {
      expect(mash.reject((_key, value) => Number.isInteger(value))).toBeInstanceOf(Hashie.Mash);
    });

    it("rejects keys for which the block returns true", () => {
      expect(mash.reject((_key, value) => Number.isInteger(value))).toEqualRuby(
        hashOf(new Hash(), [["a", "apple"]]),
      );
      expect(mash).toEqualRuby(
        hashOf(new Hash<string, unknown>(), [
          ["a", "apple"],
          ["b", 4],
        ]),
      );
    });

    describe("when using with subclass", () => {
      it("creates an instance of subclass", () => {
        const subclass = class extends Hashie.Mash {};
        const subMash = new subclass({ a: "apple", b: 4 });
        expect(subMash.reject((_key, value) => Number.isInteger(value))).toBeInstanceOf(subclass);
      });
    });
  });

  describe("#select", () => {
    let mash: InstanceType<typeof Hashie.Mash>;
    beforeEach(() => {
      mash = new Hashie.Mash({ a: "apple", b: 4 });
    });

    it("returns a Hashie::Mash", () => {
      expect(mash.select((_k, v) => typeof v === "string")).toBeInstanceOf(Hashie.Mash);
    });

    it("selects keys for which the block returns true", () => {
      expect(mash.select((_k, v) => typeof v === "string")).toEqualRuby(
        hashOf(new Hash(), [["a", "apple"]]),
      );
    });

    describe("when using with subclass", () => {
      it("creates an instance of subclass", () => {
        const subclass = class extends Hashie.Mash {};
        const subMash = new subclass({ a: 1, b: null });
        expect(subMash.select((_k, v) => typeof v === "string")).toBeInstanceOf(subclass);
      });
    });
  });

  describe(".quiet", () => {
    it("returns a subclass of the calling class", () => {
      expect(new (Hashie.Mash.quiet())()).toBeInstanceOf(Hashie.Mash);
    });

    it("memoizes and returns classes", () => {
      const callOne = Hashie.Mash.quiet();
      const callTwo = Hashie.Mash.quiet();
      const memoizedClasses = Reflect.get(Hashie.Mash, "_memoizedClasses") as Hash<
        unknown,
        unknown
      >;
      expect(memoizedClasses.size).toBe(1);
      expect(callOne).toBe(callTwo);
    });
  });

  describe("#dig", () => {
    let subject: InstanceType<typeof Hashie.Mash>;
    beforeEach(() => {
      subject = new Hashie.Mash({ a: { b: 1 } });
    });

    it("accepts both string and symbol as key", () => {
      expect(subject.dig(":a", ":b")).toBe(1);
      expect(subject.dig("a", "b")).toBe(1);
    });

    describe("when the Mash wraps a Hashie::Array", () => {
      it("handles digging into an array", () => {
        const mash = new Hashie.Mash({
          alphabet: { first_three: new Hashie.Array(["a", "b", "c"]) },
        });

        expect(mash.dig(":alphabet", ":first_three", 0)).toBe("a");
      });
    });
  });

  describe("#transform_values", () => {
    let mash: InstanceType<typeof Hashie.Mash>;
    beforeEach(() => {
      mash = new Hashie.Mash({ a: 1 });
    });

    it("returns a Hashie::Mash", () => {
      expect(mash.transformValues((v) => String(v))).toBeInstanceOf(Hashie.Mash);
    });

    it("transforms the value", () => {
      expect(mash.transformValues((v) => String(v)).a).toBe("1");
    });

    describe("when using with subclass", () => {
      it("creates an instance of subclass", () => {
        const subclass = class extends Hashie.Mash {};
        const subMash = new subclass({ a: 1 }).transformValues((a) => a + 2);
        expect(subMash).toBeInstanceOf(subclass);
      });
    });

    describe("#compact", () => {
      let mash: InstanceType<typeof Hashie.Mash>;
      beforeEach(() => {
        mash = new Hashie.Mash({ a: 1, b: null });
      });

      it("returns a Hashie::Mash", () => {
        expect(mash.compact()).toBeInstanceOf(Hashie.Mash);
      });

      it("removes keys with nil values", () => {
        expect(mash.compact()).toEqualRuby(hashOf(new Hash(), [["a", 1]]));
      });

      describe("when using with subclass", () => {
        it("creates an instance of subclass", () => {
          const subclass = class extends Hashie.Mash {};
          expect(new subclass({ a: 1, b: null }).compact()).toBeInstanceOf(subclass);
        });
      });
    });
  });

  describe("#slice", () => {
    let mash: InstanceType<typeof Hashie.Mash>;
    beforeEach(() => {
      mash = new Hashie.Mash({ a: 1, b: 2 });
    });

    it("returns a Hashie::Mash", () => {
      expect(mash.slice(":a")).toBeInstanceOf(Hashie.Mash);
    });

    it("returns a Mash with only the keys passed", () => {
      expect(mash.slice(":a").toHash()).toEqualRuby(hashOf(new Hash(), [["a", 1]]));
    });

    describe("when using with subclass", () => {
      it("creates an instance of subclass", () => {
        const subclass = class extends Hashie.Mash {};
        expect(new subclass({ a: 1, b: 2 }).slice(":a")).toBeInstanceOf(subclass);
      });
    });
  });

  describe("#transform_keys", () => {
    let mash: InstanceType<typeof Hashie.Mash>;
    beforeEach(() => {
      mash = new Hashie.Mash({ a: 1, b: 2 });
    });

    it("returns a Hashie::Mash", () => {
      expect(mash.transformKeys((k) => `${k}${k}`)).toBeInstanceOf(Hashie.Mash);
    });

    it("returns a Mash with transformed keys", () => {
      expect(mash.transformKeys((k) => `${k}${k}`)).toEqualRuby(
        hashOf(new Hash(), [
          ["aa", 1],
          ["bb", 2],
        ]),
      );
    });

    describe("when using with subclass", () => {
      it("creates an instance of subclass", () => {
        const subclass = class extends Hashie.Mash {};
        const subMash = new subclass({ a: 1, b: 2 });
        expect(subMash.transformKeys((k) => `${k}${k}`)).toBeInstanceOf(subclass);
      });
    });
  });

  describe("merging multiple hashes", () => {
    it("merges multiple hashes and mashes passed to #merge", () => {
      const mash = new Hashie.Mash({ model: "Honda" });
      const firstHash = { model: "Ford" };
      const secondHash = { model: "DeLorean" };
      expect(mash.merge(firstHash, secondHash)).toEqualRuby(
        hashOf(new Hash(), [["model", "DeLorean"]]),
      );
    });
  });

  describe("#except", () => {
    let mash: InstanceType<typeof Hashie.Mash>;
    beforeEach(() => {
      mash = new Hashie.Mash({ a: "A", b: "B" });
    });

    it("return a Hashie::Mash", () => {
      expect(mash.except(":b")).toBeInstanceOf(Hashie.Mash);
    });

    it("excludes keys", () => {
      expect(mash.except(":b")).toEqualRuby(hashOf(new Hash(), [["a", "A"]]));
    });
  });

  describe("when serialized", () => {
    let child: InstanceType<typeof Hashie.Mash>;
    let source: InstanceType<typeof Hashie.Mash>;
    beforeEach(() => {
      child = new Hashie.Mash({ name: "child" });
      source = new Hashie.Mash({
        name: "parent",
        child,
        entries: [null, false, true, 42, 1.5, child],
      });
    });

    (["yaml", "marshal"] as const).forEach((serializer) => {
      describe(`through ${serializer}`, () => {
        const recovered = (): InstanceType<typeof Hashie.Mash> =>
          serializer === "yaml"
            ? (Psych.unsafeLoad(Psych.dump(source)) as InstanceType<typeof Hashie.Mash>)
            : (Marshal.load(Marshal.dump(source)) as InstanceType<typeof Hashie.Mash>);

        it("preserves classes and values at every level", () => {
          const r = recovered();
          expect(r).toBeExactInstanceOf(Hashie.Mash);
          expect(r).toEqualRuby(source);
          expect(r.get(":child")).toBeExactInstanceOf(Hashie.Mash);
          expect(r.get(":child").get(":name")).toBe("child");
          expect(r.get(":entries").at(-1)).toBeExactInstanceOf(Hashie.Mash);
          expect(r.get(":entries").at(-1).get(":name")).toBe("child");
        });

        it("creates independent objects and nested containers", () => {
          const r = recovered();
          expect(r).not.toBe(source);
          expect(r.get(":child")).not.toBe(source.get(":child"));
          expect(r.get(":entries")).not.toBe(source.get(":entries"));
          r.get(":child").set(":name", "changed");
          r.get(":entries").push("added");

          expect(source.get(":child").get(":name")).toBe("child");
          expect(source.get(":entries").length).toBe(6);
        });

        it("preserves method access", () => {
          const r = recovered();
          expect(r.name).toBe("parent");
          expect(r.child.name).toBe("child");
        });
      });
    });
  });
});
