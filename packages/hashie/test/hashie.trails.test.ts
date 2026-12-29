import { toH } from "@blazetrails/ruby-compat/array";
import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { Hashie } from "../lib/hashie.js";
import { Hash as RbHash } from "@blazetrails/ruby-compat/hash";
import { FrozenError } from "@blazetrails/ruby-compat/frozen-error";
import {
  rbInspect,
  rbModName,
  rbObjAsString,
  rbObjClassname,
} from "@blazetrails/ruby-compat/object";

const hash = () =>
  new Hashie.Hash().replace([
    [Symbol.for("z"), 2],
    ["a", new Hashie.Array([null, "x"])],
  ]);

describe("Hashie::Hash", () => {
  it("inspects its pairs sorted by key, through rb_inspect too", () => {
    const inspected = '#<Hashie::Hash a=#<Hashie::Array [nil, "x"]> z=2>';
    expect(hash().inspect()).toBe(inspected);
    expect(rbInspect([hash()])).toBe(`[${inspected}]`);
  });

  it("keeps the original inspect as hash_inspect, array_inspect and to_s", () => {
    const inspected = '{:z=>2, "a"=>#<Hashie::Array [nil, "x"]>}';
    expect(hash().hashInspect()).toBe(inspected);
    expect(rbObjAsString(hash())).toBe(inspected);
    expect(new Hashie.Array([1, 2]).arrayInspect()).toBe("[1, 2]");
  });

  it("to_hash converts the elements of a Hashie::Array and leaves a plain Array alone", () => {
    const child = new Hashie.Hash().replace([[Symbol.for("b"), 1]]);
    const plain = [child];
    const out = new Hashie.Hash()
      .replace([
        ["converted", new Hashie.Array([child])],
        ["plain", plain],
      ])
      .toHash();
    expect((out.get("converted") as unknown[])[0]).toBeExactInstanceOf(RbHash);
    expect(out.get("plain")).toBe(plain);
  });

  it("serializes as an ordinary JSON object", () => {
    expect(JSON.stringify(hash())).toBe('{"z":2,"a":[null,"x"]}');
  });

  it("calls a to_hash that takes no arguments without any", () => {
    class Bare {
      toHash(...args: never[]) {
        return { given: args.length };
      }
    }
    class Zero {
      toHash() {
        return { given: arguments.length };
      }
    }
    const out = new Hashie.Hash()
      .replace([
        ["bare", new Bare()],
        ["zero", new Zero()],
      ])
      .toHash();
    expect(out.get("bare")).toEqual({ given: 1 });
    expect(out.get("zero")).toEqual({ given: 0 });
  });
});

describe("Hashie::Array", () => {
  it("digs through nested arrays and hashes", () => {
    const array = new Hashie.Array([new Hashie.Array(["first", "second"]), [{ a: 1 }]]);
    expect(array.dig("0", "1")).toBe("second");
    expect(array.dig(1, 0)).toEqual({ a: 1 });
    expect(new RbHash().replace([["k", [[1, 2]]]]).dig("k", 0, -1)).toBe(2);
  });

  it("maps to a plain Array", () => {
    expect(new Hashie.Array([1]).map((x) => x)).toBeExactInstanceOf(Array);
  });
});

describe("Hashie::Utils.safe_dup", () => {
  it("duplicates a value that has identity", () => {
    const value = ["hello"];
    expect(Hashie.Utils.safeDup(value)).toEqual(value);
    expect(Hashie.Utils.safeDup(value)).not.toBe(value);
  });
});

describe("Hashie", () => {
  it("is a module whose Extensions answer their Ruby names", () => {
    expect(rbObjClassname(Hashie)).toBe("Module");
    expect(rbModName(Hashie.Extensions)).toBe("Hashie::Extensions");
    expect(rbModName(Hashie.Extensions.Array)).toBe("Hashie::Extensions::Array");
  });

  it("builds an Array from a size, an Array or a list", () => {
    expect(new Hashie.Array(2).inspect()).toBe("#<Hashie::Array [nil, nil]>");
    expect(new Hashie.Array(2.5).inspect()).toBe("#<Hashie::Array [nil, nil]>");
    expect(rbInspect(Hashie.Array.of(10, 20))).toBe("#<Hashie::Array [10, 20]>");
    expect(() => new Hashie.Array(-1)).toThrow("negative array size");
  });

  it("stringifies a key named after a method it extends with", () => {
    expect(Hashie.stringifyKeysBang(toH([[Symbol.for("stringifyKeys"), 1]]))).toEqualRuby({
      stringifyKeys: 1,
    });
  });

  it("raises FrozenError for a frozen nested hash", () => {
    for (const frozen of [
      Object.freeze(toH([[Symbol.for("b"), 1]])),
      Object.freeze(new RbHash([[Symbol.for("b"), 1]])),
    ]) {
      expect(() => Hashie.stringifyKeysBang(toH([[Symbol.for("a"), frozen]]))).toThrow(FrozenError);
    }
  });

  it("reads the to_hash options with Ruby truthiness", () => {
    const options = { stringifyKeys: 0 as unknown as boolean };
    const out = new Hashie.Hash().replace([[Symbol.for("a"), 1]]).toHash(options);
    expect(out).toEqualRuby({ a: 1 });
  });

  it("stringifies and symbolizes by the type of a key", () => {
    const hash = new Hashie.Hash().replace([
      [":a", 1],
      [Symbol.for("b"), 2],
    ]);
    expect(hash.toHash({ stringifyKeys: true })).toEqualRuby({ ":a": 1, b: 2 });
    const symbolized = hash.toHash({ symbolizeKeys: true }) as Map<unknown, unknown>;
    expect([...symbolized.keys()]).toEqual([Symbol.for(":a"), Symbol.for("b")]);
  });
});
