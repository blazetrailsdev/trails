import { methodMissingPrototype } from "../lib/method-missing-proxy.js";
import { describe, expect, it, vi } from "vitest";
import { Hash } from "../lib/hash.js";
import { ArgumentError } from "../lib/argument-error.js";
import { TypeError } from "../lib/type-error.js";
import {
  aryCount,
  rbAryReplace,
  aryReject,
  ARRAY_METHOD_TABLE,
  rbFArray,
  toH,
  aryDelete,
  aryDeleteIf,
  rejectBang,
  selectBang,
  aryIncludes,
  aryJoin,
  deleteAt,
  arySlice,
  compact,
  compactBang,
  uniqBang,
  first,
  isIntersect,
  last,
  pack,
  rbAryInitialize,
  product,
  each,
  sort,
  toA,
  union,
  uniq,
  flatten,
  unpack,
  unpack1,
  sortByBang,
  zip,
} from "../lib/array.js";
import { Range } from "../lib/range.js";
import { Enumerable } from "../lib/enumerable.js";
import type { Enumerator } from "../lib/enumerator.js";
import { rbFSend, rbObjId, rbObjRespondTo } from "../lib/object.js";
import { byteslice } from "../lib/string/byte-methods.js";

const bin = (str: string): Uint8Array => Uint8Array.from(str, (c) => c.charCodeAt(0));

describe("Array#sort_by!", () => {
  it("sorts the receiver in place by the block value and answers it", () => {
    const ary = [{ seq: 2 }, { seq: 0 }, { seq: 1 }];
    expect(sortByBang(ary, (row) => row.seq)).toBe(ary);
    expect(ary.map((row) => row.seq)).toEqual([0, 1, 2]);
  });
});

describe("Array.new", () => {
  it("fills size copies of the value", () => {
    expect(rbAryInitialize(3, 7)).toEqual([7, 7, 7]);
    expect(rbAryInitialize(2)).toEqual([null, null]);
  });

  it("raises ArgumentError for a negative size", () => {
    expect(() => rbAryInitialize(-1, 0)).toThrow(new ArgumentError("negative array size"));
  });
});

describe("Array#pack", () => {
  const long = "a".repeat(100);

  it("m0 is strict Base64 with no line breaks", () => {
    expect(pack([long], "m0")).toBe(
      "YWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYQ==",
    );
  });

  it("m wraps at 60 characters and ends with a newline", () => {
    expect(pack([long], "m")).toBe(
      "YWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFh\n" +
        "YWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFh\n" +
        "YWFhYWFhYWFhYQ==\n",
    );
  });

  it("m6 wraps at the given input width rounded down to a multiple of three", () => {
    expect(pack(["abcdefghi"], "m6")).toBe("YWJjZGVm\nZ2hp\n");
  });

  it("m* is m, not m0", () => {
    expect(pack([long], "m*")).toBe(pack([long], "m"));
  });

  it("pads a partial trailing group", () => {
    expect(pack(["ab"], "m0")).toBe("YWI=");
    expect(pack(["a"], "m0")).toBe("YQ==");
    expect(pack(["abc"], "m0")).toBe("YWJj");
  });

  it("unpack N reads 32-bit integers in network byte order", () => {
    expect(unpack(Uint8Array.from([0, 0, 16, 0, 255, 255, 255, 255]), "N*")).toEqual([
      4096, 4294967295,
    ]);
  });

  it("pack H packs a hex string, high nibble first", () => {
    expect(Array.from(pack(["04a1ff"], "H*"))).toEqual([4, 161, 255]);
    expect(Array.from(pack(["abc"], "H*"))).toEqual([171, 192]);
    expect(Array.from(pack(["4a"], "H6"))).toEqual([74, 0, 0]);
    expect(Array.from(pack(["4a5b6c"], "H3"))).toEqual([74, 80]);
    expect(() => pack([1], "a")).toThrow(
      new TypeError("no implicit conversion of Integer into String"),
    );
    expect(() => pack([1], "H*")).toThrow(
      new TypeError("no implicit conversion of Integer into String"),
    );
  });

  it("encodes the empty string as the empty string", () => {
    expect(pack([""], "m")).toBe("");
    expect(pack([""], "m0")).toBe("");
  });

  it("encodes a Uint8Array's bytes and a string's UTF-8 bytes", () => {
    expect(pack([Uint8Array.of(0x00, 0x7f, 0x80, 0xff)], "m0")).toBe("AH+A/w==");
    expect(pack([Uint8Array.of(0x80, 0xff)], "m0")).toBe("gP8=");
    expect(pack(["\xff"], "m0")).toBe("w78=");
    expect(pack(["café ☃"], "m")).toBe("Y2Fmw6kg4piD\n");
  });

  it("encodes m through toBase64 as the byte loop does, and u through the loop alone", () => {
    const every = Uint8Array.from({ length: 304 }, (_, i) => i * 7);
    const packAll = (fmt: string) =>
      Array.from({ length: 300 }, (_, i) => pack([every.subarray(i % 5, (i % 5) + i)], fmt));
    const formats = ["m", "m0", "m6", "m10", "m90", "u", "u30"];

    const toBase64 = vi.spyOn(Uint8Array.prototype, "toBase64");
    let native: (string | Uint8Array)[][];
    let calls: number[];
    try {
      calls = ["m0", "m", "u"].map((fmt) => {
        toBase64.mockClear();
        pack([every], fmt);
        return toBase64.mock.calls.length;
      });
      native = formats.map(packAll);
    } finally {
      toBase64.mockRestore();
    }
    expect(calls).toEqual([1, 7, 0]);

    const descriptor = Object.getOwnPropertyDescriptor(Uint8Array.prototype, "toBase64")!;
    let looped: (string | Uint8Array)[][];
    try {
      Reflect.deleteProperty(Uint8Array.prototype, "toBase64");
      looped = formats.map(packAll);
    } finally {
      Object.defineProperty(Uint8Array.prototype, "toBase64", descriptor);
    }
    expect(native).toEqual(looped);
  });

  it("packs the HTTP Basic credential Rack::Test builds", () => {
    expect(pack(["user:pass"], "m0")).toBe("dXNlcjpwYXNz");
  });

  it("packs the x, N, n and X directives chunky_png encodes scanlines with", () => {
    expect(pack([1, 2], "xN2X")).toEqual(Uint8Array.of(0, 0, 0, 0, 1, 0, 0, 0));
    expect(pack([0x1234], "n")).toEqual(Uint8Array.of(0x12, 0x34));
    expect(pack([255], "xC*")).toEqual(Uint8Array.of(0, 255));
  });

  it("packs the a, A and Z directives", () => {
    expect(pack(["ab", "c"], "Z*a3")).toEqual(Uint8Array.of(97, 98, 0, 99, 0, 0));
    expect(pack(["abc"], "A5")).toEqual(Uint8Array.of(97, 98, 99, 32, 32));
  });

  it("raises when X backs up past the start", () => {
    expect(() => pack([], "X")).toThrow(new ArgumentError("X outside of string"));
  });

  it("raises on an unknown directive", () => {
    expect(() => pack(["a"], "Y")).toThrow(new ArgumentError("unknown pack directive 'Y' in 'Y'"));
  });

  it("raises when the array runs out", () => {
    expect(() => pack([], "m0")).toThrow(new ArgumentError("too few arguments"));
  });

  it("skips whitespace and # comments in the format", () => {
    expect(pack(["ab"], " m0")).toBe("YWI=");
    expect(pack(["ab"], "#skip\nm0")).toBe("YWI=");
  });

  it("U packs one character per codepoint, and U* takes the rest of the array", () => {
    expect(pack([101, 769], "U*")).toBe("e\u0301");
    expect(pack([97, 98], "U")).toBe("a");
    expect(pack([97, 98], "U2")).toBe("ab");
    expect(pack([0x1f600], "U")).toBe("\u{1f600}");
  });

  it("U raises on a negative codepoint", () => {
    expect(() => pack([-1], "U")).toThrow(new RangeError("pack(U): value out of range"));
  });

  it("U converts its argument with to_int", () => {
    expect(pack([233.7], "U")).toBe("\u00e9");
    expect(() => pack(["a"], "U")).toThrow(
      new TypeError("no implicit conversion of String into Integer"),
    );
  });
});

describe("Array#pack integer, float and position directives", () => {
  it("packs the CEl< header Cache::Coder writes", () => {
    expect(pack([0x81, 1.5, 15], "CEl<")).toEqual(
      bin("\x81\x00\x00\x00\x00\x00\x00\xF8?\x0F\x00\x00\x00"),
    );
  });

  it("C truncates to the low byte and converts with to_int", () => {
    expect(pack([300], "C")).toEqual(bin(","));
    expect(pack([1.5], "C")).toEqual(bin("\x01"));
    expect(() => pack(["x"], "C")).toThrow(
      new TypeError("no implicit conversion of String into Integer"),
    );
  });

  it("l packs two's complement, little-endian with < and big-endian with >", () => {
    expect(pack([-1], "l<")).toEqual(bin("\xFF\xFF\xFF\xFF"));
    expect(pack([-2], "l>")).toEqual(bin("\xFF\xFF\xFF\xFE"));
    expect(pack([2 ** 32 + 5], "l<")).toEqual(bin("\x05\x00\x00\x00"));
  });

  it("l with no modifier packs in the host byte order", () => {
    const host = String.fromCharCode(...new Uint8Array(new Uint32Array([1]).buffer));
    expect(pack([1], "l")).toEqual(bin(host));
    expect(unpack1(host, "l")).toBe(1);
  });

  it("E packs a little-endian double", () => {
    expect(pack([1], "E")).toEqual(bin("\x00\x00\x00\x00\x00\x00\xF0?"));
    expect(pack([-1.0], "E")).toEqual(bin("\x00\x00\x00\x00\x00\x00\xF0\xBF"));
    expect(() => pack(["x"], "E")).toThrow(new TypeError("can't convert String into Float"));
    expect(() => pack([null], "E")).toThrow(new TypeError("can't convert nil into Float"));
  });

  it("@ null-fills to, or truncates back to, an absolute position", () => {
    expect(pack([0], "@2C")).toEqual(bin("\x00\x00\x00"));
    expect(pack([1, 2], "@0C@5C")).toEqual(bin("\x01\x00\x00\x00\x00\x02"));
    expect(pack([1, 2], "CC@1")).toEqual(bin("\x01"));
    expect(pack([1, 2], "C@4")).toEqual(bin("\x01\x00\x00\x00"));
  });

  it("< is allowed only after the endstr types", () => {
    expect(() => pack([1], "C<")).toThrow(
      new ArgumentError("'<' allowed only after types sSiIlLqQjJ"),
    );
  });
});

describe("String#unpack", () => {
  it("unpacks U as UTF-8 code points and raises on a malformed sequence", () => {
    expect(unpack(Uint8Array.of(0x61, 0xc3, 0xa9, 0xe2, 0x82, 0xac), "U*")).toEqual([
      0x61, 0xe9, 0x20ac,
    ]);
    expect(() => unpack(Uint8Array.of(0x80), "U*")).toThrow("malformed UTF-8 character");
    expect(() => unpack(Uint8Array.of(0xe2, 0x82), "U*")).toThrow(
      "malformed UTF-8 character (expected 3 bytes, given 2 bytes)",
    );
    expect(() => unpack(Uint8Array.of(0xc0, 0x80), "U*")).toThrow("redundant UTF-8 sequence");
  });

  it("answers every item the format pushes, and packs L as it unpacks it", () => {
    const packed = pack([1, 0xffffffff, 2n], "CL>*");
    expect(packed).toEqual(bin("\x01\xff\xff\xff\xff\x00\x00\x00\x02"));
    expect(unpack(packed, "CL>*")).toEqual([1, 0xffffffff, 2]);
    expect(unpack(Uint8Array.of(7, 0, 0), "CL>*")).toEqual([7]);
    expect(unpack1(packed, "L>", { offset: 1 })).toBe(0xffffffff);
  });

  it("packs q and Q as 64-bit integers, and unpacks one past 2**53 as a bigint", () => {
    const packed = pack([-1, 2n ** 63n], "q>Q>");
    expect(packed).toEqual(bin("\xff".repeat(8) + "\x80" + "\x00".repeat(7)));
    expect(unpack(packed, "q>Q>")).toEqual([-1, 2n ** 63n]);
    expect(unpack(pack([1], "q<"), "q<")).toEqual([1]);
    const max: number | bigint | null = unpack1(pack([2n ** 63n - 1n], "q>"), "q>");
    expect(max).toBe(2n ** 63n - 1n);
  });
});

describe("String#unpack1", () => {
  const packed = Uint8Array.of(0x00, 0x11, ...pack([0x81, 1.5, -1], "CEl<"), ...bin("ab"));

  it("reads the Cache::Coder header back at its fixed offsets", () => {
    expect(unpack1(packed, "@2C")).toBe(129);
    expect(unpack1(packed, "@3E")).toBe(1.5);
    expect(unpack1(packed, "@11l<")).toBe(-1);
    expect(unpack1("\x00\x00\x00\x01", "l>")).toBe(1);
    expect(unpack1(bin("\x00\x00\x00\x80"), "l<")).toBe(-2147483648);
  });

  it("reads h as hex digits, low nibble first", () => {
    expect(unpack1("a", "h*")).toBe("16");
    expect(unpack1(bin("\xc3\xa9("), "h*")).toBe("3c9a82");
    expect(unpack1("ab", "h3")).toBe("162");
  });

  it("reads H as hex digits, high nibble first, off a String or its binary seat", () => {
    expect(unpack1(bin("\xc3\xa9("), "H*")).toBe("c3a928");
    expect(unpack1("ab", "H3")).toBe("616");
    expect(unpack1("a", "H")).toBe("6");
    expect(unpack1(new Uint8Array([0xc3, 0xa9, 0x28]), "H*")).toBe("c3a928");
    expect(unpack1(new Uint8Array(0), "H*")).toBe("");
  });

  it("reads H over every byte value, a view's own bytes and an explicit count", () => {
    const every = Uint8Array.from({ length: 256 }, (_, i) => i);
    const digits = Array.from(every, (byte) => byte.toString(16).padStart(2, "0")).join("");
    expect(unpack1(every, "H*")).toBe(digits);
    expect(unpack1(every.subarray(250), "H*")).toBe("fafbfcfdfeff");
    expect(unpack1(every, "H4", { offset: 9 })).toBe("090a");
    expect(unpack(every.subarray(0, 4), "H4H3H*")).toEqual(["0001", "020", ""]);
    expect(unpack(every.subarray(0, 4), "H2C")).toEqual(["00", 1]);
  });

  it("answers nil when the string is short of an item's bytes", () => {
    expect(unpack1("ab", "@2l<")).toBeNull();
    expect(unpack1("", "E")).toBeNull();
    expect(unpack1("a", "C*")).toBe(97);
  });

  it("raises when @ or the offset is outside of the string", () => {
    expect(() => unpack1("ab", "@3C")).toThrow(new ArgumentError("@ outside of string"));
    expect(() => unpack1("a", "C", { offset: 2 })).toThrow(
      new ArgumentError("offset outside of string"),
    );
    expect(() => unpack1("a", "y")).toThrow(
      new ArgumentError("unknown unpack directive 'y' in 'y'"),
    );
  });
});

describe("String#byteslice over an ASCII-8BIT string", () => {
  const packed = Uint8Array.of(0x00, 0x11, ...pack([0x81, 1.5, 2], "CEl<"), ...bin("ab"));

  it("counts one byte per code unit", () => {
    expect(byteslice(packed, 15, 2)).toEqual(bin("ab"));
    expect(byteslice(packed, new Range(15, null))).toEqual(bin("ab"));
    expect(byteslice(Uint8Array.of(0xff), 0, 1)).toEqual(Uint8Array.of(0xff));
  });
});

describe("Array#flatten", () => {
  it("keeps an element whose respond_to? denies to_ary and whose method_missing raises", () => {
    class Target {
      isRespondTo(): boolean {
        return false;
      }

      methodMissing(method: string): never {
        throw new Error(`undefined method '${method}'`);
      }
    }
    methodMissingPrototype(Target, { delegate: () => null });
    const target = new Target();

    expect(flatten([[target]])[0]).toBe(target);
  });

  it("answers a plain Array for an Array subclass, flat or nested", () => {
    class Sub extends Array<unknown> {}

    for (const ary of [new Sub(1, 2), new Sub(1, [2])]) {
      const result = flatten(ary);
      expect(result).toEqual([1, 2]);
      expect(result.constructor).toBe(Array);
    }
  });

  it("asks an element for to_ary once", () => {
    const toAry = vi.fn(() => ["b"]);

    expect(flatten(["a", { toAry }, ["c"]])).toEqual(["a", "b", "c"]);
    expect(toAry).toHaveBeenCalledTimes(1);
  });

  it("flattens every level and converts an element that answers to_ary", () => {
    const pair = { toAry: () => ["c", ["d"]] };
    expect(flatten(["a", [["b"], pair], null])).toEqual(["a", "b", "c", "d", null]);
  });

  it("leaves an element whose to_ary answers nil and raises when it answers a non-Array", () => {
    const none = { toAry: () => null };
    expect(flatten([none])).toEqual([none]);
    expect(() => flatten([{ toAry: () => 1 }])).toThrow(
      "can't convert Hash to Array (Hash#to_ary gives Integer)",
    );
  });

  it("raises on an array nested in itself", () => {
    const ary: unknown[] = [1];
    ary.push(ary);
    expect(() => flatten(ary)).toThrow(ArgumentError);
  });
});

describe("Array#to_a", () => {
  it("answers the receiver itself for an Array", () => {
    const ary = [1, 2];
    expect(toA(ary)).toBe(ary);
  });

  it("answers a plain Array copy for a subclass instance", () => {
    class Sub<T> extends Array<T> {}
    const ary = Sub.from([1, 2]);
    const result = toA(ary);
    expect(result).not.toBe(ary);
    expect(result.constructor).toBe(Array);
    expect(result).toEqual([1, 2]);
  });
});

describe("Array#to_h", () => {
  it("builds a Hash from [key, value] pairs, the last of a repeated key winning", () => {
    const hash = toH<string, number>([
      ["a", 1],
      ["b", 2],
      ["a", 3],
    ]);
    expect([...hash]).toEqual([
      ["a", 3],
      ["b", 2],
    ]);
  });

  it("raises TypeError for an element that is not an array", () => {
    expect(() => toH([["a", 1], "b"])).toThrow("wrong element type String at 1 (expected array)");
  });

  it("raises ArgumentError for a pair of the wrong length", () => {
    expect(() => toH([["a", 1, 2]])).toThrow("wrong array length at 0 (expected 2, was 3)");
  });

  it("builds the Hash from the pairs the block answers", () => {
    const hash = toH(["a", "bb"], (s) => [s, s.length]);
    expect([...hash]).toEqual([
      ["a", 1],
      ["bb", 2],
    ]);
    expect(() => toH(["a"], () => "x" as unknown as [string, string])).toThrow(
      "wrong element type String at 0 (expected array)",
    );
  });

  it("toA answers a Map's pairs and a Set's elements", () => {
    expect(toA(new Map([["a", 1]]))).toEqual([["a", 1]]);
    expect(toA(new Set(["asc", "desc"]))).toEqual(["asc", "desc"]);
  });
});

describe("Array#reject", () => {
  it("keeps the elements the block does not answer truthily for", async () => {
    expect(await aryReject([1, 2, 3, 4], (i) => i % 2 === 0)).toEqual([1, 3]);
    expect(await aryReject([0, "", null, false], (i) => i)).toEqual([null, false]);
  });

  it("awaits each block result before yielding the next element", async () => {
    const order: string[] = [];
    const rejected = await aryReject([1, 2, 3], async (i) => {
      order.push(`enter ${i}`);
      await Promise.resolve();
      order.push(`leave ${i}`);
      return i !== 2;
    });
    expect(rejected).toEqual([2]);
    expect(order).toEqual(["enter 1", "leave 1", "enter 2", "leave 2", "enter 3", "leave 3"]);
  });
});

describe("Array#count", () => {
  it("counts the elements the block answers truthily for", () => {
    expect(aryCount([1, 2, 3, 4], (i) => i % 2 === 0)).toBe(2);
    expect(aryCount([0, "", null, false], (i) => i)).toBe(2);
  });

  it("answers the length with no block", () => {
    expect(aryCount([1, null, 3])).toBe(3);
  });
});

describe("Array#each", () => {
  it("yields each element and returns the receiver, with or without a block", () => {
    const ary = [1, 2];
    const seen: number[] = [];
    expect(each(ary, (i) => seen.push(i))).toBe(ary);
    expect(seen).toEqual([1, 2]);
    expect(each(ary)).toBe(ary);
  });
});

describe("Array#compact and Array#uniq", () => {
  it("drops every nil element and keeps the rest in order", () => {
    expect(compact([1, null, 2, undefined, 3])).toEqual([1, 2, 3]);
    expect(compact([0, "", false])).toEqual([0, "", false]);
  });

  it("compact! removes nils in place and answers nil when there were none", () => {
    const ary = [1, null, 2, undefined, 3];
    expect(compactBang(ary)).toBe(ary);
    expect(ary).toEqual([1, 2, 3]);
    expect(compactBang(ary)).toBeNull();
  });

  it("uniq! dedups in place and answers nil when nothing was removed", () => {
    const ary = [1, 2, 1, 3, 2];
    expect(uniqBang(ary)).toBe(ary);
    expect(ary).toEqual([1, 2, 3]);
    expect(uniqBang(ary)).toBeNull();
  });

  it("dedups by eql?, not identity, keeping the first of each", () => {
    expect(uniq([1, 2, 1, 3, 2])).toEqual([1, 2, 3]);
    expect(
      uniq([
        [1, 2],
        [1, 2],
        [1, 3],
      ]),
    ).toEqual([
      [1, 2],
      [1, 3],
    ]);
    expect(uniq([{ a: 1 }, { a: 1 }])).toEqual([{ a: 1 }]);
    expect(uniq([new Map([["a", 1]]), new Map([["a", 1]]), { a: 1 }])).toEqual([
      new Map([["a", 1]]),
    ]);
  });

  it("collapses the two JS seats of one Ruby Integer", () => {
    expect(uniq([1, 1n])).toEqual([1]);
    expect(
      uniq([
        [1n, 3],
        [1, 3],
      ]),
    ).toEqual([[1n, 3]]);
  });

  it("keys on a block's result and keeps the first element per key", () => {
    expect(uniq(["a", "bb", "c", "dd"], (s) => s.length)).toEqual(["a", "bb"]);
    const x = { a: 1 };
    const y = { a: 1 };
    expect(uniq([x, y, x], (o) => rbObjId(o))).toEqual([x, y]);
    expect(uniq([x, y, x], (o) => rbObjId(o))[1]).toBe(y);
  });
});

describe("arySlice", () => {
  it("enforces Array#slice arity 1..2", () => {
    expect(() => (arySlice as (...a: unknown[]) => unknown)([1])).toThrow(ArgumentError);
    expect(() => (arySlice as (...a: unknown[]) => unknown)([1], 0, 1, 2)).toThrow(ArgumentError);
    expect(arySlice([1, 2, 3], 1, 2)).toEqual([2, 3]);
    expect(() => arySlice([1, 2, 3], 0, undefined)).toThrow(TypeError);
    expect(() => arySlice([1, 2, 3], undefined as never)).toThrow(TypeError);
    expect(() => arySlice([1, 2, 3], undefined as never, 1)).toThrow(TypeError);
  });
});

describe("arySlice index and length coercion", () => {
  const ary = [1, 2, 3];
  const slice = arySlice as (ary: unknown[], ...argv: unknown[]) => unknown;

  it("raises rb_num2long's TypeError for nil", () => {
    expect(() => slice(ary, null)).toThrow("no implicit conversion from nil to integer");
    expect(() => slice(ary, 0, null)).toThrow("no implicit conversion from nil to integer");
  });

  it("raises a TypeError naming the operand's class", () => {
    expect(() => slice(ary, "1")).toThrow(TypeError);
    expect(() => slice(ary, "1")).toThrow("no implicit conversion of String into Integer");
    expect(() => slice(ary, "1", 2)).toThrow("no implicit conversion of String into Integer");
    expect(() => slice(ary, 0, "2")).toThrow("no implicit conversion of String into Integer");
    expect(() => slice(ary, true)).toThrow("no implicit conversion of true into Integer");
  });

  it("truncates a Float toward zero", () => {
    expect(slice(ary, 1.9)).toBe(2);
    expect(slice(ary, -1.2)).toBe(3);
    expect(slice(ary, 1.5, 1.9)).toEqual([2]);
  });

  it("takes an in-range bigint and raises RangeError past long", () => {
    expect(slice(ary, 1n)).toBe(2);
    expect(slice(ary, 2n ** 40n)).toBeNull();
    expect(() => slice(ary, 2n ** 64n)).toThrow("bignum too big to convert into `long'");
  });

  it("answers nil for a start past the end and an empty array at the end", () => {
    expect(slice(ary, 5, 1)).toBeNull();
    expect(slice(ary, 3, 1)).toEqual([]);
  });
});

describe("aryDeleteIf", () => {
  it("removes every element the block answers truthily for, in place", () => {
    const ary = [1, 2, 3, 4];
    expect(aryDeleteIf(ary, (item) => item % 2 === 0)).toBe(ary);
    expect(ary).toEqual([1, 3]);
  });

  it("keeps an element the block answers nil or false for", () => {
    const ary = [0, "", null, false];
    aryDeleteIf(ary, (item) => item);
    expect(ary).toEqual([null, false]);
  });

  it("returns the receiver when nothing matched", () => {
    const ary = [1, 2];
    expect(aryDeleteIf(ary, () => false)).toBe(ary);
    expect(ary).toEqual([1, 2]);
  });

  it("keeps the unvisited elements when the block raises", () => {
    const ary = [1, 2, 3, 4, 5];
    expect(() =>
      aryDeleteIf(ary, (item) => {
        if (item === 4) throw new Error("boom");
        return item % 2 === 0;
      }),
    ).toThrow("boom");
    expect(ary).toEqual([1, 3, 4, 5]);
  });
});

describe("aryIncludes", () => {
  it("asks each element's == with the item", () => {
    const seen: unknown[] = [];
    const e = {
      equals(other: unknown) {
        seen.push(other);
        return other === "wanted";
      },
    };
    expect(aryIncludes([1, e], "wanted")).toBe(true);
    expect(aryIncludes([1, e], "other")).toBe(false);
    expect(seen).toEqual(["wanted", "other"]);
  });

  it("compares with ==, not identity", () => {
    expect(aryIncludes([[1, 2], 3], [1, 2])).toBe(true);
    expect(aryIncludes([[1, 2], 3], [2, 1])).toBe(false);
    expect(aryIncludes([], 1)).toBe(false);
  });
});

describe("aryDelete", () => {
  it("removes every == element in place and returns the last one removed", () => {
    const a = { equals: (o: unknown) => o === a || o === b };
    const b = { equals: (o: unknown) => o === a || o === b };
    const ary: unknown[] = [a, 1, b, 2];
    expect(aryDelete(ary, a)).toBe(b);
    expect(ary).toEqual([1, 2]);
  });

  it("compares with ==, not identity", () => {
    const ary: unknown[] = [[1, 2], 3];
    expect(aryDelete(ary, [1, 2])).toEqual([1, 2]);
    expect(ary).toEqual([3]);
  });

  it("returns nil, or the block's value, when nothing matched", () => {
    const ary = [1, 2];
    expect(aryDelete(ary, 3)).toBeUndefined();
    expect(aryDelete(ary, 3, (item) => `not found: ${item}`)).toBe("not found: 3");
    expect(ary).toEqual([1, 2]);
  });
});

describe("first", () => {
  it("answers the first element, or nil for an empty array", () => {
    expect(first([1, 2, 3])).toBe(1);
    expect(first([])).toBeNull();
  });

  it("reads only the first element of a Set", () => {
    expect(first(new Set(["a", "b"]))).toBe("a");
    expect(first(new Set())).toBeNull();
    let yielded = 0;
    function* each(): Generator<number> {
      for (const i of [1, 2, 3]) {
        yielded++;
        yield i;
      }
    }
    expect(first(each())).toBe(1);
    expect(yielded).toBe(1);
  });
});

describe("last", () => {
  it("answers the last element, or nil for an empty array", () => {
    expect(last([1, 2, 3])).toBe(3);
    expect(last([])).toBeNull();
  });

  it("answers the last n elements in order", () => {
    expect(last([1, 2, 3], 2)).toEqual([2, 3]);
    expect(last([1, 2, 3], 0)).toEqual([]);
    expect(last([1], 5)).toEqual([1]);
  });

  it("raises on a negative n", () => {
    expect(() => last([1], -1)).toThrow(ArgumentError);
    expect(() => last([1], -1)).toThrow("negative array size");
  });
});

describe("Array#sort", () => {
  it("orders by <=> and leaves the receiver alone", () => {
    const ary = [3, 1, 2, 1];
    expect(sort(ary)).toEqual([1, 1, 2, 3]);
    expect(sort(["b", "c", "a"])).toEqual(["a", "b", "c"]);
    expect(ary).toEqual([3, 1, 2, 1]);
  });

  it("raises ArgumentError naming both classes when <=> is nil", () => {
    class A {}
    expect(() => sort([1, new A()])).toThrow(
      new ArgumentError("comparison of Integer with A failed"),
    );
    expect(() => sort(["a", 1])).toThrow(new ArgumentError("comparison of String with 1 failed"));
  });
});

describe("Array#|", () => {
  it("keeps first occurrences across both arrays, deduplicated by eql?", () => {
    expect(union<unknown>([["a", "asc"], "b", "b"], [["a", "asc"], { x: 1 }, { x: 1 }, 1])).toEqual(
      [["a", "asc"], "b", { x: 1 }, 1],
    );
  });
});

describe("Array#intersect?", () => {
  it("answers whether the arrays share an element, compared by eql?", () => {
    expect(isIntersect([1, 2, 3], [3, 4, 5])).toBe(true);
    expect(isIntersect([1, 2, 3], [5, 6, 7])).toBe(false);
    expect(isIntersect<unknown>([["a", "asc"]], [["a", "asc"]])).toBe(true);
  });

  it("answers false when either array is empty", () => {
    expect(isIntersect([], [1])).toBe(false);
    expect(isIntersect([1], [])).toBe(false);
  });
});

describe("rbFArray", () => {
  it("answers an Array, a to_ary or a to_a, else wraps the argument", () => {
    const ary = [0, 1, 2];
    expect(rbFArray(ary)).toBe(ary);
    expect(rbFArray(null)).toEqual([]);
    expect(rbFArray({ a: 1, b: 2 })).toEqual([
      ["a", 1],
      ["b", 2],
    ]);
    expect(rbFArray(new Set([1, 2]))).toEqual([1, 2]);
    expect(rbFArray(new Range(1, 3))).toEqual([1, 2, 3]);
    expect(() => rbFArray(new Range(1, null))).toThrow(
      new RangeError("cannot convert endless range to an array"),
    );
    expect(() => rbFArray(new Range(null, 3))).toThrow(
      new globalThis.TypeError("can't iterate from NilClass"),
    );
    expect(rbFArray({ toAry: () => [1] })).toEqual([1]);
    expect(rbFArray("json")).toEqual(["json"]);
    expect(rbFArray(false)).toEqual([false]);
  });
});

describe("deleteAt", () => {
  it("removes the element at a non-negative index and answers it", () => {
    const ary = ["foo", "bar", 2];
    expect(deleteAt(ary, 1)).toBe("bar");
    expect(ary).toEqual(["foo", 2]);
  });

  it("counts a negative index back from the end", () => {
    const ary = ["foo", "bar", 2];
    expect(deleteAt(ary, -2)).toBe("bar");
    expect(ary).toEqual(["foo", 2]);
  });

  it("converts the index as NUM2LONG does before indexing", () => {
    const ary = ["a", "b", "c", "d"];
    expect(deleteAt(ary, 1.9)).toBe("b");
    expect(deleteAt(ary, -1.9)).toBe("d");
    expect(ary).toEqual(["a", "c"]);
    expect(() => deleteAt(ary, NaN)).toThrow();
    expect(ary).toEqual(["a", "c"]);
  });

  it("answers nil and leaves the array alone when the index is out of range", () => {
    const ary = ["foo"];
    expect(deleteAt(ary, 1)).toBeNull();
    expect(deleteAt(ary, -2)).toBeNull();
    expect(ary).toEqual(["foo"]);
  });
});

describe("aryJoin", () => {
  it("joins an element by its to_str", () => {
    expect(aryJoin(["a", { toStr: () => "b" }], ", ")).toBe("a, b");
  });

  it("sends each element to_s, so a Symbol contributes its name", () => {
    expect(aryJoin([Symbol.for("analyze"), ":verbose"], ", ")).toBe("analyze, :verbose");
    expect(aryJoin([Symbol.for("a"), "b", null, 1], ", ")).toBe("a, b, , 1");
  });

  it("joins a nested array in place with the same separator", () => {
    expect(aryJoin([Symbol.for("a"), ["b", [Symbol.for("c")]], null, 1], ", ")).toBe(
      "a, b, c, , 1",
    );
    expect(aryJoin([1, [], 2], ",")).toBe("1,,2");
  });

  it("puts nothing between the elements when no separator is given", () => {
    expect(aryJoin([1, [2, 3]])).toBe("123");
    expect(aryJoin([], "-")).toBe("");
  });

  it("raises ArgumentError for an array that contains itself", () => {
    const ary: unknown[] = [1];
    ary.push(ary);
    expect(() => aryJoin(ary)).toThrow(ArgumentError);
    expect(() => aryJoin(ary)).toThrow("recursive array join");
  });
});

describe("the first and to_h sends on a receiver that is not an Array", () => {
  it("first raises NoMethodError for a receiver with no each", () => {
    expect(() => first(1 as never)).toThrow("undefined method 'first' for an instance of Integer");
    expect(() => first(null as never)).toThrow("undefined method 'first' for nil");
    expect(first(new Set([7, 8]))).toBe(7);
  });

  it("to_h answers the receiver's own toH, and a plain object itself", () => {
    const hash = { a: 1 };
    expect(toH(hash)).toBe(hash);
    expect(toH({ toH: () => hash })).toBe(hash);
  });
});

describe("ARRAY_METHOD_TABLE", () => {
  const a = [3, 1, 2, 1];

  it("answers respond_to? for the names a JS array has no member for", () => {
    expect(rbObjRespondTo(a, "eachCons")).toBe(true);
    expect(rbObjRespondTo(a, "push")).toBe(true);
    expect(rbObjRespondTo(a, "exists")).toBe(false);
  });

  it("dispatches a send with MRI's answers", () => {
    expect(rbFSend(a, "rotate", -1)).toEqual([1, 3, 1, 2]);
    expect(rbFSend(a, "rindex", 1)).toBe(3);
    expect(rbFSend(a, "index", (i: number) => i < 3)).toBe(1);
    expect(rbFSend(a, "intersection", [1, 1, 3])).toEqual([3, 1]);
    expect(rbFSend(a, "difference", [1])).toEqual([3, 2]);
    expect(rbFSend(a, "union", [5])).toEqual([3, 1, 2, 5]);
    expect(rbFSend(a, "sortBy", (i: number) => -i)).toEqual([3, 2, 1, 1]);
    expect(rbFSend([], "sample")).toBeNull();
    expect(rbFSend(a, "detect", undefined, (i: number) => i < 3)).toBe(1);
    expect(rbFSend(a, "detect", () => 0)).toEqual(a);
    expect(rbFSend(a, "groupBy")).toEqual(a);
    expect(rbFSend(a, "findAll")).toEqual(a);
    expect((rbFSend(a, "groupBy", (i: number) => i % 2) as Hash<number, number[]>).get(1)).toEqual([
      3, 1, 1,
    ]);
    expect(rbFSend(a, "isOne", 3)).toBe(true);
    expect(rbFSend(a, "isAll", (i: number) => i > 0)).toBe(true);
    expect(rbFSend(a, "isAll", Number)).toBe(true);
    expect(rbFSend([Number, String], "index", String)).toBe(1);
    expect(rbFSend(a, "collect")).not.toBe(a);
    expect((rbFSend(a, "eachCons", 3) as Enumerator<number[]>).toA()).toHaveLength(2);
    expect([...(rbFSend(a, "shuffle") as number[])].sort()).toEqual([1, 1, 2, 3]);
  });
});

describe("Array#product", () => {
  it("combines one element of each array, the last varying fastest", () => {
    expect(product([1, 2], [3, 4])).toEqual([
      [1, 3],
      [1, 4],
      [2, 3],
      [2, 4],
    ]);
    expect(product([1, 2])).toEqual([[1], [2]]);
    expect(product([1, 2], [])).toEqual([]);
    expect(product([], [1])).toEqual([]);
  });
});

describe("each", () => {
  it("raises for a String or a Numeric, which have no each", () => {
    expect(() => each("ab" as never, () => null)).toThrow(
      "undefined method 'each' for an instance of String",
    );
    for (const integer of [5, 5n]) {
      expect(() => each(integer as never, () => null)).toThrow(
        "undefined method 'each' for an instance of Integer",
      );
    }
  });

  it("yields a Set's members and the [key, value] pairs of a Map or plain Hash", () => {
    const seen: unknown[] = [];
    const hash = { a: 1 };
    expect(each(hash, (i) => seen.push(i))).toBe(hash);
    each(new Map([["b", 2]]), (i) => seen.push(i));
    each(new Set(["c"]), (i) => seen.push(i));
    expect(seen).toEqual([["a", 1], ["b", 2], "c"]);
  });

  it("calls a receiver's own each", () => {
    const seen: unknown[] = [];
    class Own {
      each(block: (i: unknown) => void): string {
        block("own");
        return "answer";
      }
    }
    expect(each(new Own(), (i) => seen.push(i))).toBe("answer");
    expect(seen).toEqual(["own"]);
    const hash = { each: "data" };
    each(hash, (i) => seen.push(i));
    expect(seen.at(-1)).toEqual(["each", "data"]);
  });
});

describe("rbAryReplace", () => {
  it("replaces the receiver's contents in place and returns it", () => {
    const copy = ["a", "b", "c"];
    expect(rbAryReplace(copy, ["x"])).toBe(copy);
    expect(copy).toEqual(["x"]);
  });

  it("replaces with an array longer than the engine's argument limit", () => {
    const orig = Array.from({ length: 500_000 }, (_, i) => i);
    expect(rbAryReplace([-1], orig)).toEqual(orig);
  });
});

describe("each over a plain object", () => {
  it("yields a plain object's pairs, as Hash#each does", () => {
    const seen: unknown[] = [];
    each({ a: 1, b: 2 }, (pair: unknown) => seen.push(pair));
    expect(seen).toEqual([
      ["a", 1],
      ["b", 2],
    ]);
  });

  it("walks a plain object that is iterable as an Enumerable, not as a Hash", () => {
    const seen: unknown[] = [];
    const enumerable = {
      *[Symbol.iterator]() {
        yield "x";
        yield "y";
      },
    };
    each(enumerable, (element: unknown) => seen.push(element));
    expect(seen).toEqual(["x", "y"]);
  });
});

describe("Array#size and Array#count through the method table", () => {
  it("answers size and count as Ruby does", () => {
    expect(rbFSend([1, 2, 3], "size")).toBe(3);
    expect(rbFSend([1, 2, 2], "count")).toBe(3);
    expect(rbFSend([1, 2, 2], "count", 2)).toBe(2);
  });
  it("answers every Enumerable-module name as the module does over each", () => {
    const a = [3, 1, 2, 1];
    const each = (block: (i: unknown) => void): void => a.forEach((i) => block(i));
    const lt3 = (i: number): boolean => i < 3;
    const sends: [string, ...unknown[]][] = [
      ["first"],
      ["first", 2],
      ["take", 2],
      ["takeWhile", (i: number) => i > 1],
      ["drop", 1],
      ["isAny", lt3],
      ["isNone", lt3],
      ["isOne", 3],
      ["sum"],
      ["sum", 10],
      ["select", lt3],
      ["findAll", lt3],
      ["grep", Number],
      ["groupBy", lt3],
      ["tally"],
      ["filterMap", (i: number) => (i < 3 ? i * 2 : null)],
      ["select"],
      ["findAll"],
      ["groupBy"],
      ["grep", Number],
    ];
    const module = Enumerable.prototype as unknown as Record<
      string,
      (...args: unknown[]) => unknown
    >;
    for (const [mid, ...args] of sends) {
      expect(Object.hasOwn(ARRAY_METHOD_TABLE, mid), mid).toBe(true);
      expect(rbObjRespondTo(a, mid), mid).toBe(true);
      expect(rbFSend(a, mid, ...args), mid).toEqual(module[mid].call({ each }, ...args));
    }
    const slices: number[][] = [];
    expect(rbFSend(a, "eachSlice", 3, (slice: number[]) => slices.push(slice))).toBe(a);
    expect(slices).toEqual([[3, 1, 2], [1]]);
    expect(rbFSend([], "first")).toBeNull();
    expect(() => rbFSend(a, "first", -1)).toThrow("negative array size");
    expect(() => rbFSend(a, "first", undefined)).toThrow(
      "no implicit conversion from nil to integer",
    );
    expect(() => rbFSend(a, "first", null)).toThrow("no implicit conversion from nil to integer");
    for (const mid of ["filterMap", "takeWhile"]) {
      expect(() => rbFSend(a, mid), mid).toThrow();
      expect(() => module[mid].call({ each }), mid).toThrow();
    }
    expect(Object.keys(ARRAY_METHOD_TABLE).filter((mid) => mid in Array.prototype)).toEqual([]);
    const hash = rbFSend(a, "toH", (i: number) => [String(i), i]) as Hash<string, number>;
    expect(hash).toBeInstanceOf(Hash);
    expect(hash.toA()).toEqual([
      ["3", 3],
      ["1", 1],
      ["2", 2],
    ]);
    expect(() => rbFSend(a, "toH")).toThrow("wrong element type Integer at 0 (expected array)");
  });

  it("answers respond_to? for every name a send finds in the table", () => {
    for (const mid of Object.keys(ARRAY_METHOD_TABLE)) {
      expect(rbObjRespondTo([1], mid), mid).toBe(true);
    }
  });

  it("leaves an own member and a subclass's method ahead of the table", () => {
    const m = "abc".match(/b/)!;
    expect(rbFSend(m, "index")).toBe(1);
    class Stack extends Array<number> {
      first(): string {
        return "top";
      }
    }
    expect(rbFSend(Stack.from([1, 2]), "first")).toBe("top");
    expect(rbFSend(Stack.from([1, 2]), "size")).toBe(2);
    expect(rbFSend([1, 2], "length")).toBe(2);
  });
});

describe("selectBang / rejectBang", () => {
  it("keeps the elements the block answers truthily for and answers the receiver", () => {
    const ary = [1, 2, 3, 4];
    expect(selectBang(ary, (x) => x % 2 === 0)).toBe(ary);
    expect(ary).toEqual([2, 4]);
  });

  it("answers nil when select! removes nothing", () => {
    expect(selectBang([1, 2], () => 0)).toBeNull();
  });

  it("removes the elements the block answers truthily for and answers the receiver", () => {
    const ary = [1, 2, 3, 4];
    expect(rejectBang(ary, (x) => x > 2)).toBe(ary);
    expect(ary).toEqual([1, 2]);
  });

  it("answers nil when reject! removes nothing", () => {
    expect(rejectBang([1, 2], () => false)).toBeNull();
  });
});

describe("Array#zip", () => {
  it("pads a short argument with nil and drops the surplus of a long one", () => {
    expect(zip([1, 2], [3], [4, 5, 6])).toEqual([
      [1, 3, 4],
      [2, null, 5],
    ]);
  });

  it("raises TypeError for an argument without each, unless the receiver is empty", () => {
    expect(zip([], "12", null)).toEqual([]);
    expect(() => zip([1, 2], "12")).toThrow(
      new TypeError("wrong argument type String (must respond to :each)"),
    );
  });
});
