import { describe, expect, it } from "vitest";
import { ExtensionValue } from "@blazetrails/msgpack";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { build, canonicalize } from "../../parity/build.js";
import { FAMILIES } from "../../parity/generate.js";
import { float, int, str, sym, type Spec } from "../../parity/value-spec.js";

describe("parity value-spec", () => {
  it("carries no JSON number and survives a JSON round trip", () => {
    for (const { edges } of Object.values(FAMILIES)) {
      for (const { spec } of edges) {
        const text = JSON.stringify(spec);
        expect(JSON.stringify(JSON.parse(text))).toBe(text);
        JSON.parse(text, (_key, value: unknown) => {
          expect(typeof value).not.toBe("number");
          return value;
        });
      }
    }
  });
});

describe("parity build", () => {
  it("builds nil, true and false", () => {
    expect(build({ t: "nil" })).toBeNull();
    expect(build({ t: "bool", v: "true" })).toBe(true);
    expect(build({ t: "bool", v: "false" })).toBe(false);
  });

  it("builds an Integer as a number up to 2**53 - 1 and as a BigInt past it", () => {
    expect(build(int("9007199254740991"))).toBe(9007199254740991);
    expect(build(int("9007199254740992"))).toBe(9007199254740992n);
    expect(build(int("-9223372036854775808"))).toBe(-9223372036854775808n);
    expect(build({ t: "int", v: "1", js: "bigint" })).toBe(1n);
  });

  it("builds a whole Float as a boxed Number", () => {
    expect(build(float("1.0"))).toBeInstanceOf(Number);
    expect(canonicalize(build(float("1.0")))).not.toBe(canonicalize(build(int(1))));
  });

  it("tells -0.0 from 0.0", () => {
    expect(Object.is(Number(build(float("-0.0"))), -0)).toBe(true);
    expect(canonicalize(build(float("-0.0")))).toBe('["float","8000000000000000"]');
    expect(canonicalize(build(float("0.0")))).toBe('["float","0000000000000000"]');
  });

  it("builds a str as a string and a bin or an ASCII-8BIT str as bytes", () => {
    expect(build(str("é"))).toBe("é");
    expect(build(str("\ufeffa"))).toBe("\ufeffa");
    expect(build({ t: "str", enc: "UTF-8", bytes: "61", times: "3" })).toBe("aaa");
    expect(build({ t: "bin", bytes: "FF00" })).toEqual(Uint8Array.of(255, 0));
    expect(build({ t: "str", enc: "ASCII-8BIT", bytes: "FF" })).toEqual(Uint8Array.of(255));
  });

  it("builds a map in pair order, with keys that are not Strings", () => {
    const spec: Spec = {
      t: "map",
      v: [
        [str("2"), int(1)],
        [str("1"), int(2)],
        [{ t: "nil" }, { t: "array", v: [int(3)] }],
      ],
    };
    const map = build(spec) as Hash<unknown, unknown>;
    expect([...map.keys()]).toEqual(["2", "1", null]);
    expect(canonicalize(map)).toBe(
      '["map",[["str","32"],["int","1"]],[["str","31"],["int","2"]],[["nil"],["array",["int","3"]]]]',
    );
  });

  it("builds a nest and an ext", () => {
    expect(build({ t: "nest", depth: "3", v: int(1) })).toEqual([[[1]]]);
    const ext = build({ t: "ext", type: "-1", bytes: "AB" }) as ExtensionValue;
    expect([ext.type, ext.payload]).toEqual([-1, Uint8Array.of(0xab)]);
  });

  it("describes a Symbol and a String of the same characters differently", () => {
    expect(canonicalize(build(sym("a")))).toBe('["sym","61"]');
    expect(canonicalize(build(str("a")))).toBe('["str","61"]');
  });
});
