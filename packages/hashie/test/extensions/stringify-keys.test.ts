import { toH } from "@blazetrails/ruby-compat/array";
import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { Hashie } from "../../lib/hashie.js";
import { Hash, hashAref, hashAset, keys } from "@blazetrails/ruby-compat/hash";
import { extend, include } from "@blazetrails/ruby-compat/include";

import { StringifyKeys } from "../../lib/extensions/stringify-keys.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface DummyClass extends StringifyKeys {}
class DummyClass extends Hash<unknown, unknown> {}
include(DummyClass, StringifyKeys);

type Subject = typeof Hashie | typeof StringifyKeys | DummyClass;

let subject: Subject;
let object: object;

function invokeStringify(method: "stringifyKeys" | "stringifyKeysBang"): object {
  if (subject === object) {
    return (subject as DummyClass)[method]();
  } else {
    return (subject as typeof Hashie)[method](object);
  }
}

function itBehavesLikeStringifyKeysBang() {
  it("converts keys to strings", () => {
    hashAset(object, Symbol.for("abc"), "abc");
    hashAset(object, 123, "123");
    invokeStringify("stringifyKeysBang");
    expect(
      keys(object as Hash<string, unknown>).filter((k) => ["abc", "123"].includes(k)).length,
    ).toBe(2);
  });

  it("converts nested instances of the same class", () => {
    const ab = new DummyClass();
    const cd = new DummyClass();
    hashAset(object, Symbol.for("ab"), ab);
    ab.set(Symbol.for("cd"), cd);
    cd.set(Symbol.for("ef"), "abcdef");
    invokeStringify("stringifyKeysBang");
    expect(object).toEqualRuby({ ab: { cd: { ef: "abcdef" } } });
  });

  it("converts nested hashes", () => {
    hashAset(
      object,
      Symbol.for("ab"),
      toH([[Symbol.for("cd"), toH([[Symbol.for("ef"), "abcdef"]])]]),
    );
    invokeStringify("stringifyKeysBang");
    expect(object).toEqualRuby({ ab: { cd: { ef: "abcdef" } } });
  });

  it("converts nested arrays", () => {
    const ab = [new DummyClass(), new DummyClass()];
    hashAset(object, Symbol.for("ab"), ab);
    ab[0].set(Symbol.for("cd"), "abcd");
    ab[1].set(Symbol.for("ef"), "abef");
    invokeStringify("stringifyKeysBang");
    expect(object).toEqualRuby({ ab: [{ cd: "abcd" }, { ef: "abef" }] });
  });
}

function itBehavesLikeStringifyKeys() {
  it("converts keys to strings", () => {
    hashAset(object, Symbol.for("abc"), "def");
    const copy = invokeStringify("stringifyKeys");
    expect(hashAref(copy, "abc")).toBe("def");
  });

  it("does not alter the original", () => {
    hashAset(object, Symbol.for("abc"), "def");
    const copy = invokeStringify("stringifyKeys");
    expect(keys(object as Hash<string, unknown>)).toEqual([Symbol.for("abc")]);
    expect(keys(copy as Hash<string, unknown>)).toEqual(["abc"]);
  });
}

describe("Hashie::Extensions::StringifyKeys", () => {
  beforeEach(() => {
    subject = new DummyClass();
    object = subject;
  });

  describe("#stringify_keys!", () => {
    itBehavesLikeStringifyKeysBang();

    it("returns itself", () => {
      expect((subject as DummyClass).stringifyKeysBang()).toBe(subject);
    });
  });

  describe("class methods", () => {
    beforeEach(() => {
      subject = StringifyKeys;
      object = new Hash();
    });

    describe(".stringify_keys", () => {
      itBehavesLikeStringifyKeys();
    });

    describe(".stringify_keys!", () => {
      itBehavesLikeStringifyKeysBang();
    });
  });

  describe("singleton methods", () => {
    const expectedHash = { a: 1, b: { c: 2 } };
    let extended: DummyClass;

    beforeEach(() => {
      extended = extend(
        new Hash<unknown, unknown>().merge(
          toH([
            [Symbol.for("a"), 1],
            [Symbol.for("b"), toH([[Symbol.for("c"), 2]])],
          ]),
        ),
        StringifyKeys,
      ) as unknown as DummyClass;
    });

    describe(".stringify_keys", () => {
      it("does not raise error", () => {
        expect(() => extended.stringifyKeys()).not.toThrow();
      });

      it("produces expected stringified hash", () => {
        expect(extended.stringifyKeys()).toEqualRuby(expectedHash);
      });
    });

    describe(".stringify_keys!", () => {
      it("does not raise error", () => {
        expect(() => extended.stringifyKeysBang()).not.toThrow();
      });

      it("produces expected stringified hash", () => {
        expect(extended.stringifyKeysBang()).toEqualRuby(expectedHash);
      });
    });
  });
});

describe("Hashie", () => {
  beforeEach(() => {
    subject = Hashie;
    object = new Hash();
  });

  describe(".stringify_keys", () => {
    itBehavesLikeStringifyKeys();
  });

  describe(".stringify_keys!", () => {
    itBehavesLikeStringifyKeysBang();
  });
});
