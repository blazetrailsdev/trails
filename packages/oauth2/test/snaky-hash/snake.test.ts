import { sort, toH } from "@blazetrails/ruby-compat/array";
import type {} from "@blazetrails/vitest-matchers";
import { Mash } from "@blazetrails/hashie/mash.js";
import { Hash, merge } from "@blazetrails/ruby-compat/hash";
import { include, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbStrToI } from "@blazetrails/ruby-compat/string/convert";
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
    const b = new TheSnakedHash(toH([[Symbol.for("zxc"), "zxc"]]));
    expect(a.merge(b)).toBeInstanceOf(TheSnakedHash);
  });

  it("returns a SnakyHash::Snake from a snake + hash merge", () => {
    const a = new TheSnakedHash({ asd: "asd" });
    const b = toH([[Symbol.for("zxc"), "zxc"]]);
    expect(a.merge(b)).toBeInstanceOf(TheSnakedHash);
  });

  it("returns a Hash from a hash + snake merge", () => {
    const a = new TheSnakedHash({ asd: "asd" });
    const b = toH([[Symbol.for("zxc"), "zxc"]]);
    const res = merge(b, a);
    expect(res).not.toBeInstanceOf(TheSnakedHash);
    expect(res).toBeTypeOf("object");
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
          sort([...hash.keys()]).forEach((key, index) => {
            const keyInt = Number(rbStrToI(rbObjAsString(key)));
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
            new Hash<string | symbol, unknown>()
              .set("3", "v")
              .set("5", 7)
              .set(Symbol.for("very_fine_hat"), "feathers"),
          ),
      );
      dump = snakyKlass.dump(snake);
      hydrated = snakyKlass.load(dump);
    });

    it("can initialize", () => {
      expect(snake).toEqualRuby(
        toH([
          [Symbol.for("0"), 4],
          [Symbol.for("1"), "a"],
          [
            Symbol.for("very_fine_hat"),
            toH([
              [Symbol.for("3"), "v"],
              [Symbol.for("5"), 7],
              [Symbol.for("very_fine_hat"), "feathers"],
            ]),
          ],
        ]),
      );
    });

    it("can dump", () => {
      expect(dump).toBe(
        '{"1":"a","0":4,"very_fine_hat":{"3":"v","5":7,"very_fine_hat":"feathers"}}',
      );
    });

    it("can load", () => {
      expect(hydrated).toEqualRuby(
        toH([
          [Symbol.for("dog_1"), "a"],
          [Symbol.for("cat_0"), 4],
          [
            Symbol.for("cat_2"),
            toH([
              [Symbol.for("dog_0"), "v"],
              [Symbol.for("dog_1"), 7],
              [Symbol.for("cat_2"), "feathers"],
            ]),
          ],
        ]),
      );
    });

    it("can access keys", () => {
      expect(hydrated.get("1")).toBeNull();
      expect(hydrated.get(1)).toBeNull();
      expect(hydrated.get("dog_1")).toBe("a");
      expect(hydrated.get(Symbol.for("dog_1"))).toBe("a");
      expect(hydrated.dog_1).toBe("a");
      expect(hydrated.get("0")).toBeNull();
      expect(hydrated.get(0)).toBeNull();
      expect(hydrated.get("cat_0")).toBe(4);
      expect(hydrated.get(Symbol.for("cat_0"))).toBe(4);
      expect(hydrated.cat_0).toBe(4);
      expect(hydrated.very_fine_hat).toBeNull();
      expect(hydrated.cat_2).toEqualRuby(
        toH([
          [Symbol.for("cat_2"), "feathers"],
          [Symbol.for("dog_0"), "v"],
          [Symbol.for("dog_1"), 7],
        ]),
      );
      expect(hydrated.cat_2.cat_2).toBe("feathers");
      expect(hydrated.cat_2.get("cat_2")).toBe("feathers");
      expect(hydrated.cat_2.get(Symbol.for("cat_2"))).toBe("feathers");
      expect(hydrated.cat_2.dog_0).toBe("v");
      expect(hydrated.cat_2.dog_1).toBe(7);
    });
  });
});
