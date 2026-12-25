import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbDbl2num } from "@blazetrails/ruby-compat/numeric";
import { rbInspect, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { b } from "@blazetrails/ruby-compat/string/b";
import { encode } from "@blazetrails/ruby-compat/string/encode";
import { forceEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { describe, expect, it } from "vitest";
import { Flipper } from "../../lib/flipper.js";

const { Typecast } = Flipper;

const bytes = (string: string): Uint8Array =>
  Uint8Array.from(string, (character) => character.charCodeAt(0));

describe("Flipper::Typecast", () => {
  for (const [value, expected] of [
    [null, false],
    ["", false],
    [0, false],
    [1, true],
    ["0", false],
    ["1", true],
    [true, true],
    [false, false],
    ["true", true],
    ["false", false],
  ]) {
    describe(`#to_boolean for ${rbInspect(value)}`, () => {
      it(`returns ${rbObjAsString(expected)}`, () => {
        expect(Typecast.toBoolean(value)).toBe(expected);
      });
    });
  }

  for (const [value, expected] of [
    [null, 0],
    ["", 0],
    [0, 0],
    [1, 1],
    ["1", 1],
    ["99", 99],
  ]) {
    describe(`#to_integer for ${rbInspect(value)}`, () => {
      it(`returns ${rbObjAsString(expected)}`, () => {
        expect(Typecast.toInteger(value)).toBe(expected);
      });
    });
  }

  for (const [value, expected] of [
    [null, rbDbl2num(0)],
    ["", rbDbl2num(0)],
    [0, rbDbl2num(0)],
    [1, rbDbl2num(1)],
    [1.1, 1.1],
    ["0.01", 0.01],
    ["1", rbDbl2num(1)],
    ["99", rbDbl2num(99)],
  ]) {
    describe(`#to_float for ${rbInspect(value)}`, () => {
      it(`returns ${rbObjAsString(expected)}`, () => {
        expect(Typecast.toFloat(value)).toStrictEqual(expected);
      });
    });
  }

  for (const [value, expected] of [
    [null, 0],
    ["", 0],
    [0, 0],
    [rbDbl2num(0), rbDbl2num(0)],
    [1, 1],
    [1.1, 1.1],
    ["0.01", 0.01],
    ["1", 1],
    ["1.1", 1.1],
    ["99", 99],
    ["99.9", 99.9],
  ]) {
    describe(`#to_number for ${rbInspect(value)}`, () => {
      it(`returns ${rbObjAsString(expected)}`, () => {
        expect(Typecast.toNumber(value)).toStrictEqual(expected);
      });
    });
  }

  for (const [value, expected] of [
    [null, new Set()],
    ["", new Set()],
    [new Set([1, 2]), new Set([1, 2])],
    [[1, 2], new Set([1, 2])],
  ] as const) {
    describe(`#to_set for ${rbInspect(value)}`, () => {
      it(`returns ${rbObjAsString(expected)}`, () => {
        expect(Typecast.toSet(value)).toEqual(expected);
      });
    });
  }

  it("raises argument error for integer value that cannot be converted to an integer", () => {
    const subject = () => Typecast.toInteger(["asdf"]);
    expect(subject).toThrow(new ArgumentError('["asdf"] cannot be converted to an integer'));
  });

  it("raises argument error for float value that cannot be converted to an float", () => {
    const subject = () => Typecast.toFloat(["asdf"]);
    expect(subject).toThrow(new ArgumentError('["asdf"] cannot be converted to a float'));
  });

  it("raises argument error for bad integer percentage", () => {
    const subject = () => Typecast.toNumber(["asdf"]);
    expect(subject).toThrow(new ArgumentError('["asdf"] cannot be converted to a number'));
  });

  it("raises argument error for bad float percentage", () => {
    const subject = () => Typecast.toNumber(["asdf.0"]);
    expect(subject).toThrow(new ArgumentError('["asdf.0"] cannot be converted to a number'));
  });

  it("raises argument error for set value that cannot be converted to a set", () => {
    const subject = () => Typecast.toSet("asdf");
    expect(subject).toThrow(new ArgumentError('"asdf" cannot be converted to a set'));
  });

  describe("#features_hash", () => {
    it("returns new hash", () => {
      const hash = {
        search: {
          boolean: null,
        },
      };
      const result = Typecast.featuresHash(hash);
      expect(result).not.toBe(hash);
      expect(result["search"]).not.toBe(hash["search"]);
    });

    it("converts does not convert expressions", () => {
      const hash = {
        search: {
          boolean: null,
          expression: { Equal: [{ Property: ["plan"] }, "basic"] },
          groups: ["a", "b"],
          actors: ["User;1"],
          percentage_of_actors: null,
          percentage_of_time: null,
        },
      };
      const result = Typecast.featuresHash(hash);
      expect(result).toEqual({
        search: {
          boolean: null,
          expression: { Equal: [{ Property: ["plan"] }, "basic"] },
          groups: new Set(["a", "b"]),
          actors: new Set(["User;1"]),
          percentage_of_actors: null,
          percentage_of_time: null,
        },
      });
    });

    it("converts gate value arrays to sets", () => {
      const hash = {
        search: {
          boolean: null,
          groups: ["a", "b"],
          actors: ["User;1"],
          percentage_of_actors: null,
          percentage_of_time: null,
        },
      };
      const result = Typecast.featuresHash(hash);
      expect(result).toEqual({
        search: {
          boolean: null,
          groups: new Set(["a", "b"]),
          actors: new Set(["User;1"]),
          percentage_of_actors: null,
          percentage_of_time: null,
        },
      });
    });

    it("converts gate value boolean and integers to strings", () => {
      const hash = {
        search: {
          boolean: true,
          groups: new Set(),
          actors: new Set(),
          percentage_of_actors: 10,
          percentage_of_time: 15,
        },
      };
      const result = Typecast.featuresHash(hash);
      expect(result).toEqual({
        search: {
          boolean: "true",
          groups: new Set(),
          actors: new Set(),
          percentage_of_actors: "10",
          percentage_of_time: "15",
        },
      });
    });

    it("converts string gate keys to symbols", () => {
      const hash = {
        search: {
          boolean: null,
          groups: new Set(),
          actors: new Set(),
          percentage_of_actors: null,
          percentage_of_time: null,
        },
      };
      const result = Typecast.featuresHash(hash);
      expect(result).toEqual({
        search: {
          boolean: null,
          groups: new Set(),
          actors: new Set(),
          percentage_of_actors: null,
          percentage_of_time: null,
        },
      });
    });
  });

  describe("to_feature_name", () => {
    it("keeps accented and non-latin characters", () => {
      expect(Typecast.toFeatureName("caf\u00E9")).toEqual("caf\u00E9");
      expect(Typecast.toFeatureName("\u65B0\u6A5F\u80FD")).toEqual("\u65B0\u6A5F\u80FD");
    });

    it("removes invisible format and control characters", () => {
      expect(Typecast.toFeatureName("f\u200Bea\u2060ture")).toEqual("feature");
      expect(Typecast.toFeatureName("\uFEFFfeat\u00ADure")).toEqual("feature");
      expect(Typecast.toFeatureName("feat\u0000ure")).toEqual("feature");
    });

    it("removes default-ignorable fillers and other blank characters", () => {
      const invisibleCharacters = {
        "hangul filler": "\u3164",
        "hangul choseong filler": "\u115F",
        "hangul jungseong filler": "\u1160",
        "halfwidth hangul filler": "\uFFA0",
        "braille pattern blank": "\u2800",
        "khmer vowel inherent aq": "\u17B4",
      };

      for (const [name, character] of Object.entries(invisibleCharacters)) {
        expect(Typecast.toFeatureName(`fea${character}ture`), name).toEqual("feature");
      }
    });

    it("keeps non-default-ignorable format characters", () => {
      expect(Typecast.toFeatureName("\u06DDfeature")).toEqual("\u06DDfeature");
    });

    it("trims unicode whitespace", () => {
      expect(Typecast.toFeatureName("\u00A0feature\u3000")).toEqual("feature");
      expect(Typecast.toFeatureName("  feature  ")).toEqual("feature");
    });

    it("removes invalid utf-8 bytes", () => {
      expect(Typecast.toFeatureName(forceEncoding(bytes("feature\xFF"), "UTF-8"))).toEqual(
        "feature",
      );
    });

    it("converts other encodings to utf-8", () => {
      expect(Typecast.toFeatureName(forceEncoding(bytes("caf\xE9"), "ISO-8859-1"))).toEqual("café");
      expect(Typecast.toFeatureName(forceEncoding(bytes("\x93\xFA\x96\x7B"), "Shift_JIS"))).toEqual(
        "日本",
      );
      expect(Typecast.toFeatureName(encode("f\u200Beature ", "UTF-16LE"))).toEqual("feature");
    });

    it("reads binary strings as utf-8", () => {
      expect(Typecast.toFeatureName(b("café"))).toEqual("café");
      expect(Typecast.toFeatureName(bytes("feature\xFF"))).toEqual("feature");
    });

    it("reads strings in encodings without a utf-8 converter as utf-8 when valid", () => {
      expect(Typecast.toFeatureName(forceEncoding(bytes("feature"), "UTF-7"))).toEqual("feature");
      expect(Typecast.toFeatureName(forceEncoding(bytes("caf\xE9"), "Windows-1258"))).toEqual("");
    });

    it("returns empty string for nil", () => {
      expect(Typecast.toFeatureName(null)).toEqual("");
    });
  });

  it("converts to and from json", () => {
    const source = { foo: "bar" };
    const output = Typecast.toJSON(source);
    expect(Typecast.fromJson(output)).toEqual(source);
  });

  it("converts to and from gzip", () => {
    const source = "foo bar";
    const output = Typecast.toGzip(source);
    expect(Typecast.fromGzip(output)).toEqual(source);
  });
});
