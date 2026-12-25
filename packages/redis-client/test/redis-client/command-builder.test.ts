import { CommandBuilder } from "@blazetrails/redis-client";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { toEnum } from "@blazetrails/ruby-compat/enumerator";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { describe, expect, it } from "vitest";

describe("RedisClient", () => {
  describe("CommandBuilderTest", () => {
    const call = (args: unknown[], kwargs: Record<string, unknown> = {}) =>
      CommandBuilder.generate(args, kwargs);

    it("positional", () => {
      expect(call(["a", "b", "c"])).toEqual(["a", "b", "c"]);
    });

    it("array", () => {
      expect(call(["a", ["b", "c"]])).toEqual(["a", "b", "c"]);
    });

    it("hash", () => {
      expect(call(["a", { b: "c" }])).toEqual(["a", "b", "c"]);
    });

    it("symbol", () => {
      expect(call(["a", { b: "c" }, "d"])).toEqual(["a", "b", "c", "d"]);
    });

    it("numeric", () => {
      expect(call([1, 2.3])).toEqual(["1", "2.3"]);
    });

    it("kwargs boolean", () => {
      expect(call([], { ttl: null, ex: false, withscores: true })).toEqual(["withscores"]);
    });

    it("kwargs values", () => {
      expect(call([], { ttl: 42 })).toEqual(["ttl", "42"]);
    });

    it("nil kwargs", () => {
      expect(CommandBuilder.generate(["a", "b", "c"])).toEqual(["a", "b", "c"]);
    });

    it("positional with kwargs", () => {
      expect(
        call(["SET", "k", "v"], {
          ex: 60,
          nx: true,
          xx: false,
          px: null,
          mode: "fast",
          ratio: 1.5,
        }),
      ).toEqual(["SET", "k", "v", "ex", "60", "nx", "mode", "fast", "ratio", "1.5"]);
    });

    it("empty command", () => {
      expect(() => call([])).toThrow(ArgumentError);

      expect(() => call([], { ex: false, px: null })).toThrow(ArgumentError);
    });

    it("unsupported type", () => {
      class Unsupported {}
      expect(() => call(["SET", new Unsupported()])).toThrow(TypeError);

      expect(() => call(["SET", "k"], { ex: new Unsupported() })).toThrow(TypeError);

      expect(() => call(["SET", "k"], { ex: [1, 2] })).toThrow(TypeError);
    });

    it("to ary and enumerable", () => {
      class Custom {
        constructor(readonly items: unknown[]) {}

        toAry(): unknown[] {
          return this.items;
        }
      }
      expect(call(["a", new Custom(["b", "c"])])).toEqual(["a", "b", "c"]);
      const each = {
        each(block: (value: string) => unknown) {
          for (const value of ["a", "b"]) block(value);
        },
      };
      expect(CommandBuilder.generate(toEnum(each, "each"))).toEqual(["a", "b"]);
    });
  });
});
