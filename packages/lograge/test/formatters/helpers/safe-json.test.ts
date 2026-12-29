import { afterEach, describe, expect, it, vi } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { JSON } from "@blazetrails/ruby-compat/json";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { b } from "@blazetrails/ruby-compat/string/b";
import {
  forceEncoding,
  isValidEncoding,
  rbObjEncoding,
} from "@blazetrails/ruby-compat/string/force-encoding";
import { SafeJson } from "../../../lib/formatters/helpers/safe-json.js";
import { hashOf } from "../../support/hash.js";

describe("Lograge::Formatters::Helpers::SafeJson", () => {
  const replacement = "\uFFFD";
  const binaryUtf8 = b("不正な値です。");
  const invalidUtf8 = forceEncoding(
    Uint8Array.from([...b("abc"), 0xff, ...b("def")]),
    Encoding.UTF_8,
  );
  const invalidBinary = Uint8Array.from([...b("abc"), 0xff, 0xfe, ...b("def")]);

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe(".dump", () => {
    it("serializes well formed data", () => {
      expect(SafeJson.dump({ status: 200, path: "/" })).toEqual('{"status":200,"path":"/"}');
    });

    it("serializes non-ASCII binary strings that hold valid UTF-8", () => {
      const output = SafeJson.dump({ error: b("StandardError: 不正な値です。") });
      expect(JSON.parse(output)).toEqual({ error: "StandardError: 不正な値です。" });
    });

    it("replaces bytes that are not valid UTF-8", () => {
      expect(JSON.parse(SafeJson.dump({ params: invalidUtf8 }))).toEqual({
        params: `abc${replacement}def`,
      });
    });

    it("keeps the last value for keys that serialize to the same name", () => {
      const data = hashOf([Symbol.for("status"), 200], ["status", "ok"]);
      expect(JSON.parse(SafeJson.dump(data))).toEqual({ status: "ok" });
    });

    it("serializes exceptions whose message holds non-ASCII binary bytes", () => {
      const output = SafeJson.dump({
        exception_object: Object.assign(new StandardError(), { toS: () => binaryUtf8 }),
      });
      expect(JSON.parse(output)).toEqual({ exception_object: "不正な値です。" });
    });

    it("serializes symbols that hold non-ASCII binary bytes", () => {
      expect(JSON.parse(SafeJson.dump({ value: binaryUtf8 }))).toEqual({
        value: "不正な値です。",
      });
    });

    it("serializes strings in dummy encodings that have no converter", () => {
      const output = SafeJson.dump({
        value: forceEncoding(b("+ZeVnLIqe-"), Encoding.find("UTF-7")),
        bad: invalidUtf8,
      });
      expect(JSON.parse(output)).toEqual({
        value: "+ZeVnLIqe-",
        bad: `abc${replacement}def`,
      });
    });

    it("raises with the original error as the cause if the retry also fails", () => {
      vi.spyOn(JSON, "dump").mockImplementation(() => {
        throw new JSON.GeneratorError("first");
      });

      let cause: unknown;
      expect(() => {
        try {
          SafeJson.dump({ status: 200 });
        } catch (error) {
          cause = (error as Error).cause;
          throw error;
        }
      }).toThrow(JSON.GeneratorError);
      expect(cause).toBeInstanceOf(JSON.GeneratorError);
    });

    it("does not modify the data it was given", () => {
      const data = { error: binaryUtf8, nested: [{ params: invalidUtf8 }] };

      SafeJson.dump(data);

      expect(rbObjEncoding(data.error)).toEqual(Encoding.BINARY);
      expect(rbObjEncoding(data.nested[0].params)).toEqual(Encoding.UTF_8);
      expect(isValidEncoding(data.nested[0].params, Encoding.UTF_8)).toBeFalsy();
    });
  });

  describe(".normalize", () => {
    it("stringifies keys and keeps the last value for colliding keys", () => {
      const data = hashOf([Symbol.for("status"), 200], ["status", "ok"], [1, "one"]);
      expect(SafeJson.normalize(data)).toEqual({ status: "ok", "1": "one" });
    });

    it("normalizes strings inside nested hashes and arrays", () => {
      const normalized = SafeJson.normalize({
        outer: { inner: [binaryUtf8, invalidBinary] },
      }) as { outer: { inner: string[] } };

      expect(normalized).toEqual({
        outer: { inner: ["不正な値です。", `abc${replacement.repeat(2)}def`] },
      });
      expect(normalized.outer.inner).toSatisfy((inner: string[]) =>
        inner.every((s) => rbObjEncoding(s) === Encoding.UTF_8),
      );
    });

    it("normalizes keys", () => {
      expect(SafeJson.normalize(new Map([[binaryUtf8, 1]]))).toEqual({ "不正な値です。": 1 });
    });

    it("transcodes strings in other encodings to UTF-8", () => {
      const normalized = SafeJson.normalize(
        forceEncoding(Uint8Array.from([0x93, 0xfa, 0x96, 0x7b, 0x8c, 0xea]), Encoding.SHIFT_JIS),
      ) as string;

      expect(normalized).toEqual("日本語");
      expect(rbObjEncoding(normalized)).toEqual(Encoding.UTF_8);
    });

    it("replaces bytes that are invalid in a non UTF-8 encoding", () => {
      const string = forceEncoding(Uint8Array.from([...b("abc"), 0xff]), Encoding.US_ASCII);
      expect(SafeJson.normalize(string)).toEqual(`abc${replacement}`);
    });

    it("keeps objects that can be serialized on their own", () => {
      class Klass {
        toJSON(): string {
          return "custom";
        }
      }
      const object = new Klass();

      expect(SafeJson.normalize(object)).toBe(object);
    });

    it("uses to_s for objects whose serialization raises ArgumentError", () => {
      class Klass {
        toJSON(): string {
          throw new ArgumentError("unknown keyword: :quirks_mode");
        }

        toString(): string {
          return "fallback";
        }
      }
      const object = new Klass();

      expect(SafeJson.normalize(object)).toEqual("fallback");
      expect(SafeJson.dump({ value: object })).toEqual('{"value":"fallback"}');
    });

    it("converts symbols to strings", () => {
      expect(SafeJson.normalize(["a", "b"])).toEqual(["a", "b"]);
    });

    it("returns valid UTF-8 strings unchanged", () => {
      const string = "valid";
      expect(SafeJson.normalize(string)).toBe(string);
    });

    it("returns numbers, booleans and nil unchanged", () => {
      expect(SafeJson.normalize([1, 1.5, null, true, false])).toEqual([1, 1.5, null, true, false]);
    });
  });
});
