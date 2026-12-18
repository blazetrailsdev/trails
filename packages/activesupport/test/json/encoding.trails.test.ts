import { describe, it, expect, vi } from "vitest";

import { ActiveSupportJSON } from "../../lib/json.js";
import { Encoding, JSONGemEncoder } from "../../lib/json/encoding.js";
import { ToJsonWithActiveSupportEncoder } from "../../lib/core-ext/object/json.js";

describe("JSON Encoding default time precision (trails)", () => {
  it("encodes an Instant at the default precision of 3", () => {
    expect(Encoding.timePrecision).toBe(3);
    const time = Temporal.Instant.from("2010-01-01T00:00:00Z");
    expect(ActiveSupportJSON.encode(time)).toBe('"2010-01-01T00:00:00.000Z"');
  });

  it("encodes a UTC ZonedDateTime with a Z offset", () => {
    const time = Temporal.ZonedDateTime.from("2010-01-01T00:00:00[UTC]");
    expect(ActiveSupportJSON.encode(time)).toBe('"2010-01-01T00:00:00.000Z"');
  });

  it("encodes an offset ZonedDateTime with its numeric offset", () => {
    const time = Temporal.ZonedDateTime.from("2010-01-01T00:00:00[-05:00]");
    expect(ActiveSupportJSON.encode(time)).toBe('"2010-01-01T00:00:00.000-05:00"');
  });

  it("encodes a PlainDate without a time part", () => {
    expect(ActiveSupportJSON.encode(Temporal.PlainDate.from("2005-02-01"))).toBe('"2005-02-01"');
  });

  it("encodes a PlainDate as %Y/%m/%d when the standard time format is off", () => {
    const old = Encoding.useStandardJsonTimeFormat;
    Encoding.useStandardJsonTimeFormat = false;
    try {
      expect(ActiveSupportJSON.encode(Temporal.PlainDate.from("2005-02-01"))).toBe('"2005/02/01"');
    } finally {
      Encoding.useStandardJsonTimeFormat = old;
    }
  });
});

describe("JSONGemEncoder#jsonify copy-on-write (trails)", () => {
  it("encodes nested plain objects and arrays of JSON-native leaves", () => {
    const value = { a: 1, b: [1, "x", null, true], c: { d: { e: "f" } } };
    expect(ActiveSupportJSON.encode(value)).toBe(
      '{"a":1,"b":[1,"x",null,true],"c":{"d":{"e":"f"}}}',
    );
  });

  it("encodes a Map nested inside a plain object", () => {
    const value = {
      a: 1,
      m: new Map<unknown, unknown>([
        [1, "one"],
        ["k", [NaN]],
      ]),
    };
    expect(ActiveSupportJSON.encode(value)).toBe('{"a":1,"m":{"1":"one","k":[null]}}');
  });

  it("encodes values with asJson after unchanged siblings", () => {
    const record = new (class {
      asJson() {
        return { id: 7 };
      }
    })();
    const value = { a: "x", b: [1, 2, record, 3], c: record };
    expect(ActiveSupportJSON.encode(value)).toBe('{"a":"x","b":[1,2,{"id":7},3],"c":{"id":7}}');
  });

  it("does not mutate its input when a value changes", () => {
    const value = { a: 1, b: NaN, c: [Infinity] };
    expect(ActiveSupportJSON.encode(value)).toBe('{"a":1,"b":null,"c":[null]}');
    expect(value.b).toBeNaN();
    expect(value.c[0]).toBe(Infinity);
  });

  it("copies from the first key or element when it changes", () => {
    expect(ActiveSupportJSON.encode({ a: NaN, b: 1 })).toBe('{"a":null,"b":1}');
    expect(ActiveSupportJSON.encode([NaN, 1])).toBe("[null,1]");
  });

  it("keeps the unchanged prefix and key order when a middle value changes", () => {
    expect(ActiveSupportJSON.encode({ d: 1, b: 2, c: NaN, a: 3 })).toBe(
      '{"d":1,"b":2,"c":null,"a":3}',
    );
    expect(ActiveSupportJSON.encode([1, 2, NaN, 3])).toBe("[1,2,null,3]");
  });

  it("encodes sparse array holes as null whether or not the array is copied", () => {
    // eslint-disable-next-line no-sparse-arrays
    expect(ActiveSupportJSON.encode([1, , 3])).toBe("[1,null,3]");
    // eslint-disable-next-line no-sparse-arrays
    expect(ActiveSupportJSON.encode([1, , NaN])).toBe("[1,null,null]");
  });
});

describe("JSON Encoding a bigint (trails)", () => {
  it("encodes a bigint through Numeric#as_json at the root and nested", () => {
    expect(ActiveSupportJSON.encode(1n)).toBe("1");
    expect(ActiveSupportJSON.encode({ id: 99999999999999999999n })).toBe(
      '{"id":99999999999999999999}',
    );
    expect(new JSONGemEncoder().encode({ id: 99999999999999999999n })).toBe(
      '{"id":99999999999999999999}',
    );
  });
});

describe("JSON Encoding a boxed Float (trails)", () => {
  it("keeps the point of a whole-valued Float", () => {
    expect(ActiveSupportJSON.encode(new Number(1))).toBe("1.0");
    expect(ActiveSupportJSON.encode({ a: new Number(1), b: [new Number(1e20)], c: 1 })).toBe(
      '{"a":1.0,"b":[1.0e+20],"c":1}',
    );
    expect(ActiveSupportJSON.encode([new Number(NaN), new Number(Infinity)])).toBe("[null,null]");
  });

  it("keeps the point on an engine without JSON.rawJSON", () => {
    vi.stubGlobal("JSON", { parse: JSON.parse, stringify: JSON.stringify });
    try {
      expect(ActiveSupportJSON.encode({ a: new Number(1) })).toBe('{"a":1.0}');
      expect(ActiveSupportJSON.encode(["@1.0", "@@2.0", new Number(1e20), 1])).toBe(
        '["@1.0","@@2.0",1.0e+20,1]',
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("JSON round-trip of a bignum (trails)", () => {
  it("decodes an encoded bigint past 2**53 exactly", () => {
    expect(ActiveSupportJSON.decode(ActiveSupportJSON.encode({ id: 9007199254740993n }))).toEqual({
      id: 9007199254740993n,
    });
  });

  it("encodes an object whose asJson returns itself through Object#to_json", () => {
    class SelfJson {
      asJson(): unknown {
        return this;
      }

      toS(): string {
        return "self-json";
      }

      toJSON = ToJsonWithActiveSupportEncoder.toJSON;
    }
    expect(ActiveSupportJSON.encode([new SelfJson()])).toBe('["self-json"]');
  });
});
