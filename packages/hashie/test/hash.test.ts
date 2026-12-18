import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { Hashie, type ToHashOptions } from "../lib/hashie.js";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import { Psych } from "@blazetrails/ruby-compat/psych";

const hashieHash = (...pairs: [unknown, unknown][]) => new Hashie.Hash().replace(pairs);
const rubyHash = (...pairs: [unknown, unknown][]) => new Hash<unknown, unknown>().replace(pairs);

class BareCustomMash extends Hashie.Mash {
  override toHash() {
    return new Hash<unknown, unknown>();
  }
}

describe("Hash", () => {
  it("is convertible to a Hashie::Mash", () => {
    const mash = hashieHash([":some", "hash"]).toMash();
    expect(mash).toBeInstanceOf(Hashie.Mash);
    expect(mash.some).toBe("hash");
  });

  it("#stringify_keys! turns all keys into strings", () => {
    const hash = hashieHash([":a", "hey"], [123, "bob"]);
    hash.stringifyKeysBang();
    expect(hash).toEqualRuby(hashieHash(["a", "hey"], ["123", "bob"]));
  });

  it("#stringify_keys! turns all keys into strings recursively", () => {
    const hash = hashieHash([":a", "hey"], [123, rubyHash([345, "hey"])]);
    hash.stringifyKeysBang();
    expect(hash).toEqualRuby(hashieHash(["a", "hey"], ["123", rubyHash(["345", "hey"])]));
  });

  it("#stringify_keys returns a hash with stringified keys", () => {
    const hash = hashieHash([":a", "hey"], [123, "bob"]);
    const stringifiedHash = hash.stringifyKeys();
    expect(hash).toEqualRuby(hashieHash([":a", "hey"], [123, "bob"]));
    expect(stringifiedHash).toEqualRuby(hashieHash(["a", "hey"], ["123", "bob"]));
  });

  it("#to_hash returns a hash with same keys", () => {
    const hash = hashieHash(["a", "hey"], [123, "bob"], ["array", [1, 2, 3]]);
    const stringifiedHash = hash.toHash();
    expect(stringifiedHash).toEqualRuby(rubyHash(["a", "hey"], [123, "bob"], ["array", [1, 2, 3]]));
  });

  it("#to_hash with stringify_keys set to true returns a hash with stringified_keys", () => {
    const hash = hashieHash(["a", "hey"], [123, "bob"], ["array", [1, 2, 3]]);
    const symbolizedHash = hash.toHash({ stringifyKeys: true });
    expect(symbolizedHash).toEqualRuby(
      rubyHash(["a", "hey"], ["123", "bob"], ["array", [1, 2, 3]]),
    );
  });

  it("#to_hash with symbolize_keys set to true returns a hash with symbolized keys", () => {
    const hash = hashieHash(["a", "hey"], [123, "bob"], ["array", [1, 2, 3]]);
    const symbolizedHash = hash.toHash({ symbolizeKeys: true });
    expect(symbolizedHash).toEqualRuby(
      rubyHash([":a", "hey"], [123, "bob"], [":array", [1, 2, 3]]),
    );
  });

  it("#to_hash should not blow up when #to_hash doesn't accept arguments", () => {
    const h = new Hashie.Hash();
    h.set(":key", new BareCustomMash());
    expect(() => h.toHash()).not.toThrow();
  });

  describe("when the value is an object that respond_to to_hash", () => {
    class ClassRespondsToHash {
      toHash(options: ToHashOptions = {}) {
        return hashieHash(["a", "hey"], [":b", "bar"], [123, "bob"], ["array", [1, 2, 3]]).toHash(
          options,
        );
      }
    }

    it("#to_hash returns a hash with same keys", () => {
      const hash = hashieHash(
        ["a", "hey"],
        [123, "bob"],
        ["array", [1, 2, 3]],
        [":subhash", new ClassRespondsToHash()],
      );
      const stringifiedHash = hash.toHash();

      const expected = rubyHash(
        ["a", "hey"],
        [123, "bob"],
        ["array", [1, 2, 3]],
        [":subhash", rubyHash(["a", "hey"], [":b", "bar"], [123, "bob"], ["array", [1, 2, 3]])],
      );

      expect(stringifiedHash).toEqualRuby(expected);
    });

    it("#to_hash with stringify_keys set to true returns a hash with stringified_keys", () => {
      const hash = hashieHash(
        ["a", "hey"],
        [123, "bob"],
        ["array", [1, 2, 3]],
        [":subhash", new ClassRespondsToHash()],
      );
      const symbolizedHash = hash.toHash({ stringifyKeys: true });

      const expected = rubyHash(
        ["a", "hey"],
        ["123", "bob"],
        ["array", [1, 2, 3]],
        ["subhash", rubyHash(["a", "hey"], ["b", "bar"], ["123", "bob"], ["array", [1, 2, 3]])],
      );

      expect(symbolizedHash).toEqualRuby(expected);
    });

    it("#to_hash with symbolize_keys set to true returns a hash with symbolized keys", () => {
      const hash = hashieHash(
        ["a", "hey"],
        [123, "bob"],
        ["array", [1, 2, 3]],
        [":subhash", new ClassRespondsToHash()],
      );
      const symbolizedHash = hash.toHash({ symbolizeKeys: true });

      const expected = rubyHash(
        [":a", "hey"],
        [123, "bob"],
        [":array", [1, 2, 3]],
        [":subhash", rubyHash([":a", "hey"], [":b", "bar"], [123, "bob"], [":array", [1, 2, 3]])],
      );

      expect(symbolizedHash).toEqualRuby(expected);
    });
  });

  describe("when serialized", () => {
    type Row = Hash<unknown, unknown>;
    let child: Row;
    let source: Row;

    beforeEach(() => {
      child = rubyHash([":name", "child"]);
      source = rubyHash(
        [":name", "parent"],
        [":child", child],
        [":entries", [null, false, true, 42, 1.5, child]],
      );
    });

    for (const serializer of ["yaml", "marshal"]) {
      describe(`through ${serializer}`, () => {
        let recovered: Row;

        beforeEach(() => {
          recovered = (
            serializer === "yaml"
              ? Psych.unsafeLoad(Psych.dump(source))
              : Marshal.load(Marshal.dump(source))
          ) as Row;
        });

        it("preserves classes and values at every level", () => {
          expect(recovered).toBeExactInstanceOf(Hash);
          expect(recovered).toEqualRuby(source);
          expect(recovered.get(":child")).toBeExactInstanceOf(Hash);
          expect((recovered.get(":child") as Row).get(":name")).toBe("child");
          const last = (recovered.get(":entries") as unknown[]).at(-1);
          expect(last).toBeExactInstanceOf(Hash);
          expect((last as Row).get(":name")).toBe("child");
        });

        it("creates independent objects and nested containers", () => {
          expect(recovered).not.toBe(source);
          expect(recovered.get(":child")).not.toBe(source.get(":child"));
          expect(recovered.get(":entries")).not.toBe(source.get(":entries"));
          (recovered.get(":child") as Row).set(":name", "changed");
          (recovered.get(":entries") as unknown[]).push("added");

          expect((source.get(":child") as Row).get(":name")).toBe("child");
          expect((source.get(":entries") as unknown[]).length).toBe(6);
        });
      });
    }
  });
});
