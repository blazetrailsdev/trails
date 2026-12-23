import type {} from "@blazetrails/vitest-matchers";
import { Mash } from "@blazetrails/hashie/mash.js";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { succ } from "@blazetrails/ruby-compat/string/succ";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { afterEach, describe, expect, it } from "vitest";
import type { Extensions } from "../../../lib/snaky-hash/extensions.js";

type Upcase = { toUpperCase(): string };

export type HashKlass = (new (hash?: object) => Mash) & {
  get(hash: object): Mash & { dump(): string };
  dump(obj: object): string;
  load(rawHash: unknown): Mash;
  loadValueExtensions(): Extensions;
  loadExtensions(): Extensions;
  loadHashExtensions(): Extensions;
  dumpValueExtensions(): Extensions;
  dumpExtensions(): Extensions;
  dumpHashExtensions(): Extensions;
};

export function itBehavesLikeASerializedHash(subject: HashKlass): void {
  describe("::dump", () => {
    afterEach(() => {
      subject.dumpValueExtensions().reset();
      subject.dumpHashExtensions().reset();
    });

    it("returns a JSON string", () => {
      const value = subject.dump({ hello: "World" });
      expect(value).toBe('{"hello":"World"}');
    });

    it("does not remove nil values", () => {
      const value = subject.dump({ hello: "World", nilValue: null });
      expect(value).toBe('{"hello":"World","nil_value":null}');
    });

    it("does not remove empty strings", () => {
      const value = subject.dump({ hello: "World", nilValue: "" });
      expect(value).toBe('{"hello":"World","nil_value":""}');
    });

    it("does not remove false", () => {
      const value = subject.dump({ hello: "World", falseValue: false });
      expect(value).toBe('{"hello":"World","false_value":false}');
    });

    it("removes any empty items from top-level arrays", () => {
      const value = subject.dump({ hello: "World", array: [null, 1, 2, "", false] });
      expect(value).toBe('{"hello":"World","array":[1,2,"",false]}');
    });

    it("passes through any extensions that have been added", () => {
      subject.dumpExtensions().add("test", (value: Upcase) => value.toUpperCase());
      const value = subject.dump({ hello: "WORLD" });
      expect(value).toBe('{"hello":"WORLD"}');
    });

    it("works with nested hashes", () => {
      subject
        .dumpExtensions()
        .add("test", (value: unknown) => (typeof value === "string" ? value.toUpperCase() : value));
      const value = subject.dump({
        hello: "world",
        nested: { vegetable: "potato", more_nesting: { fruit: "banana" } },
      });
      expect(value).toBe(
        '{"hello":"WORLD","nested":{"vegetable":"POTATO","more_nesting":{"fruit":"BANANA"}}}',
      );
    });

    it("works with nested hashes in arrays", () => {
      subject
        .dumpExtensions()
        .add("test", (value: unknown) => (typeof value === "string" ? value.toUpperCase() : value));
      const value = subject.dump({
        hello: "world",
        nested: {
          vegetables: [{ name: "potato" }, { name: "cucumber" }],
          more_nesting: { fruits: [{ name: "banana" }, { name: "apple" }] },
        },
      });
      expect(value).toBe(
        '{"hello":"WORLD","nested":{"vegetables":[{"name":"POTATO"},{"name":"CUCUMBER"}],"more_nesting":{"fruits":[{"name":"BANANA"},{"name":"APPLE"}]}}}',
      );
    });
  });

  describe("::load", () => {
    afterEach(() => {
      subject.loadValueExtensions().reset();
      subject.loadHashExtensions().reset();
    });

    it("creates a Hashie::Mash from the given JSON", () => {
      const hash = subject.load('{"hello":"world"}');
      expect(hash).toBeInstanceOf(Mash);
      expect(hash.get("hello")).toBe("world");
    });

    it("creates an empty Mash if the given value is nil", () => {
      const hash = subject.load(null);
      expect(hash).toBeInstanceOf(Mash);
      expect(hash).toBeEmpty();
    });

    it("creates a hash with nil value", () => {
      const hash = subject.load('{"myCount":null}');
      expect(hash).toBeInstanceOf(Mash);
      expect(hash.get("myCount")).toBeNull();
    });

    it("creates a hash with empty value", () => {
      const hash = subject.load('{"myCount":""}');
      expect(hash).toBeInstanceOf(Mash);
      expect(hash.get("myCount")).toBe("");
    });

    it("creates a hash with 0 value", () => {
      const hash = subject.load('{"myCount":0}');
      expect(hash).toBeInstanceOf(Mash);
      expect(hash.get("myCount")).toBe(0);
    });

    it("creates an empty Mash if the JSON is an empty string", () => {
      const hash = subject.load("");
      expect(hash).toBeInstanceOf(Mash);
      expect(hash).toBeEmpty();
    });

    it("passes through any extensions that have been added", () => {
      subject.loadExtensions().add("test", (value: Upcase) => value.toUpperCase());
      const hash = subject.load('{"hello":"world"}');
      expect(hash).toBeInstanceOf(Mash);
      expect(hash.get("hello")).toBe("WORLD");
    });

    it("works with nested hashes", () => {
      subject
        .loadExtensions()
        .add("test", (value: unknown) => (typeof value === "string" ? value.toLowerCase() : null));
      const hash = subject.load(
        '{"hello":"WORLD","nested":{"vegetable":"POTATO","more_nesting":{"fruit":"BANANA"}}}',
      );
      expect(hash).toBeInstanceOf(Mash);
      expect(hash).toEqualRuby({
        hello: "world",
        nested: { vegetable: "potato", more_nesting: { fruit: "banana" } },
      });
    });

    it("works with nested hashes in arrays", () => {
      subject
        .loadExtensions()
        .add("test", (value: unknown) => (typeof value === "string" ? value.toLowerCase() : null));
      const hash = subject.load(
        '{"num":3,"hello":"WORLD","nested":{"vegetables":[{"name":"POTATO"},{"name":"CUCUMBER"}],"more_nesting":{"fruits":[{"name":"BANANA"},{"name":"APPLE"}]}}}',
      );
      expect(hash).toBeInstanceOf(Mash);
      expect(hash).toEqualRuby({
        num: null,
        hello: "world",
        nested: {
          vegetables: [{ name: "potato" }, { name: "cucumber" }],
          more_nesting: { fruits: [{ name: "banana" }, { name: "apple" }] },
        },
      });
    });

    it("is unable to upcase keys, because instantiation of a SnakyHash downcases keys", () => {
      subject.loadHashExtensions().add("test", (value: unknown) => {
        if (rbObjIsKindOf(value, Hash)) {
          return (value as Mash).transformKeys((key) => (key as string).toUpperCase());
        } else {
          return value;
        }
      });
      const hash = subject.load('{"some_hash":{"name":"Michael"}}');
      expect(hash).toBeInstanceOf(Mash);
      expect(hash).toEqualRuby({ some_hash: { name: "Michael" } });
    });

    it("passes through hashes through their own extensions", () => {
      subject.loadHashExtensions().add("test", (value: unknown) => {
        if (rbObjIsKindOf(value, Hash)) {
          return (value as Mash).transformKeys((key) => succ(key as string));
        } else {
          return value;
        }
      });
      const hash = subject.load('{"some_hash":{"name":"Michael"}}');
      expect(hash).toBeInstanceOf(Mash);
      expect(hash).toEqualRuby({ some_hasi: { namf: "Michael" } });
    });

    it("passes hashes through their own extension and return non-hash values properly", () => {
      subject.loadHashExtensions().add("test", (value: unknown) => {
        if (rbObjIsKindOf(value, Hash)) {
          return (value as Mash).isKey("name") ? hashAref(value as object, "name") : value;
        } else {
          return value;
        }
      });
      const hash = subject.load('{"some_hash":{"name":"Michael"}}');
      expect(hash).toBeInstanceOf(Mash);
      expect(hash).toEqualRuby({ some_hash: "Michael" });
    });
  });
}
