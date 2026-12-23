import type {} from "@blazetrails/vitest-matchers";
import { Mash } from "@blazetrails/hashie/mash.js";
import { Hash, merge } from "@blazetrails/ruby-compat/hash";
import { include, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbStrToI } from "@blazetrails/ruby-compat/string/convert";
import { symbolToS } from "@blazetrails/ruby-compat/symbol";
import { beforeEach, describe, expect, it } from "vitest";
import { SnakyHash } from "../../lib/snaky-hash/snaky-hash.js";
import type { HashKlass } from "./support/a-serialized-hash.js";
import { itBehavesLikeASnakyHashInstance } from "./support/a-snaked-hash-instance.js";

describe("SnakyHash::Snake", () => {
  class TheSnakedHash extends Mash {}
  include(TheSnakedHash, new SnakyHash.Snake({ keyType: "string" }));

  itBehavesLikeASnakyHashInstance(TheSnakedHash);

  it("returns a SnakyHash::Snake from a snake + snake merge", () => {
    const a = new TheSnakedHash({ asd: "asd" });
    const b = new TheSnakedHash({ ":zxc": "zxc" });
    expect(a.merge(b)).toBeInstanceOf(TheSnakedHash);
  });

  it("returns a SnakyHash::Snake from a snake + hash merge", () => {
    const a = new TheSnakedHash({ asd: "asd" });
    const b = { ":zxc": "zxc" };
    expect(a.merge(b)).toBeInstanceOf(TheSnakedHash);
  });

  it("returns a Hash from a hash + snake merge", () => {
    const a = new TheSnakedHash({ asd: "asd" });
    const b = { ":zxc": "zxc" };
    const res = merge(b, a);
    expect(res).not.toBeInstanceOf(TheSnakedHash);
    expect(rbObjIsKindOf(res, Hash)).toBe(true);
  });

  describe("when serializer: true", () => {
    let snakyKlass: HashKlass;
    let snake: Mash;
    let dump: string;
    let hydrated: Mash;

    beforeEach(() => {
      const klass = class extends Mash {};
      include(klass, new SnakyHash.Snake({ keyType: "symbol", serializer: true }));
      snakyKlass = klass as unknown as HashKlass;

      snakyKlass.loadHashExtensions().add("keys_are_based", (value: unknown) => {
        if (rbObjIsKindOf(value, Hash)) {
          const hash = value as Mash;
          [...hash.keys()].sort().forEach((key, index) => {
            const keyInt = Number(rbStrToI(symbolToS(key as string)));
            const ref: unknown = hash.delete(key);
            const encodedKey = keyInt > 0 ? `dog-${index}` : `cat-${index}`;
            hash.set(encodedKey, ref);
          });
        }
        return value;
      });

      snake = new snakyKlass(
        new Hash<string, unknown>()
          .set("1", "a")
          .set("0", 4)
          .set(
            "VeryFineHat",
            new Hash<string, unknown>().set("3", "v").set("5", 7).set(":very_fine_hat", "feathers"),
          ),
      );
      dump = snakyKlass.dump(snake);
      hydrated = snakyKlass.load(dump);
    });

    it("can initialize", () => {
      expect(snake).toEqualRuby({
        ":0": 4,
        ":1": "a",
        ":very_fine_hat": { ":3": "v", ":5": 7, ":very_fine_hat": "feathers" },
      });
    });

    it("can dump", () => {
      expect(dump).toBe(
        '{"0":4,"1":"a","very_fine_hat":{"3":"v","5":7,"very_fine_hat":"feathers"}}',
      );
    });

    it("can load", () => {
      expect(hydrated).toEqualRuby({
        ":dog_1": "a",
        ":cat_0": 4,
        ":cat_2": {
          ":dog_0": "v",
          ":dog_1": 7,
          ":cat_2": "feathers",
        },
      });
    });

    it("can access keys", () => {
      expect(hydrated.get("1")).toBeNull();
      expect(hydrated.get(1)).toBeNull();
      expect(hydrated.get("dog_1")).toBe("a");
      expect(hydrated.get(":dog_1")).toBe("a");
      expect(hydrated.dog_1).toBe("a");
      expect(hydrated.get("0")).toBeNull();
      expect(hydrated.get(0)).toBeNull();
      expect(hydrated.get("cat_0")).toBe(4);
      expect(hydrated.get(":cat_0")).toBe(4);
      expect(hydrated.cat_0).toBe(4);
      expect(hydrated.very_fine_hat).toBeNull();
      expect(hydrated.cat_2).toEqualRuby({ ":cat_2": "feathers", ":dog_0": "v", ":dog_1": 7 });
      expect(hydrated.cat_2.cat_2).toBe("feathers");
      expect(hydrated.cat_2.get("cat_2")).toBe("feathers");
      expect(hydrated.cat_2.get(":cat_2")).toBe("feathers");
      expect(hydrated.cat_2.dog_0).toBe("v");
      expect(hydrated.cat_2.dog_1).toBe(7);
    });
  });
});
