import { describe, expect, it } from "vitest";
import { Time } from "@blazetrails/date";
import {
  ArgumentError,
  EOFError,
  Hash,
  RangeError,
  rbEqual,
  rbFSend,
  rbRegInitStr,
  RegexpError,
  TypeError,
} from "@blazetrails/ruby-compat";
import { URI } from "@blazetrails/ruby-compat/uri";
import { CBOR, CBOR as MessagePack } from "../lib/index.js";
import type { UnpackerOptions } from "../lib/index.js";

const bin = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

function hash(pairs: [unknown, unknown][]): Hash<unknown, unknown> {
  const h = new Hash<unknown, unknown>();
  for (const [key, value] of pairs) h.set(key, value);
  return h;
}

function bignumToBytes(bn: bigint): string {
  const hex = bn.toString(16);
  return hex
    .match(/..?/g)!
    .map((a) => String.fromCharCode(parseInt(a, 16)))
    .join("");
}

describe("MessagePack", () => {
  it("nil", () => {
    check(1, null);
  });

  it("true", () => {
    check(1, true);
  });

  it("false", () => {
    check(1, false);
  });

  it("zero", () => {
    check(1, 0);
  });

  it("positive fixnum", () => {
    check(1, 1);
    check(2, 2 ** 6);
    check(2, 2 ** 7 - 1);
  });

  it("positive int 8", () => {
    check(1, -1);
    check(2, 2 ** 7);
    check(2, 2 ** 8 - 1);
  });

  it("positive int 16", () => {
    check(3, 2 ** 8);
    check(3, 2 ** 16 - 1);
    check(3, 1024);
    check(4, [1024]);
  });

  it("positive int 32", () => {
    check(5, 2 ** 16);
    check(5, 2 ** 32 - 1);
  });

  it("positive int 64", () => {
    check(9, 2 ** 32);
    check(9, 2n ** 64n - 1n);
  });

  it("negative fixnum", () => {
    check(1, -1);
    check(1, -24);
    check(2, -25);
  });

  it("negative int 8", () => {
    check(2, -(2 ** 5 + 1));
    check(2, -(2 ** 7));
  });

  it("negative int 16", () => {
    check(2, -(2 ** 7 + 1));
    check(2, -256);
    check(3, -(2 ** 15));
  });

  it("negative int 32", () => {
    check(3, -(2 ** 15 + 1));
    check(3, -(2 ** 16));
    check(5, -(2 ** 31));
    check(5, -(2 ** 32));
  });

  it("negative int 64", () => {
    check(5, -(2 ** 31 + 1));
    check(9, -(2n ** 63n));
    check(9, -(2n ** 64n));
  });

  it("half", () => {
    check(3, new Number(1.0));
    check(3, new Number(-1.0));
    check(3, new Number(-2.0));
    check(3, new Number(65504.0));
    check(3, new Number(-65504.0));
    check(3, new Number(1 * 2 ** -14));
    check(3, new Number(-1 * 2 ** -14));
    check(3, new Number(1 * 2 ** -14 - 1 * 2 ** -24));
    check(3, new Number(1 * 2 ** -24));
    check(3, new Number(-1 * 2 ** -24));
    check(5, new Number(1 * 2 ** -14 - 0.5 * 2 ** -24));
    check(5, new Number(1.5 * 2 ** -24));
    check(3, new Number(1.5 * 2 ** -23));
    check(5, new Number(1.75 * 2 ** -23));
    check(3, new Number(Infinity));
    check(3, new Number(-Infinity));

    const raw = rbFSend(NaN, "toCbor") as Uint8Array;
    expect(raw.length).toBe(3);
    expect(Number.isNaN(MessagePack.unpack(raw))).toBe(true);
  });

  it("double", () => {
    check(9, 0.1);
    check(9, -0.1);
  });

  it("fixraw", () => {
    checkRaw(1, 0);
    checkRaw(1, 23);
  });

  it("raw 16", () => {
    checkRaw(2, 2 ** 5);
    checkRaw(3, 2 ** 16 - 1);
  });

  it("raw 32", () => {
    checkRaw(5, 2 ** 16);
  });

  it("fixarray", () => {
    checkArray(1, 0);
    checkArray(1, (1 << 4) - 1);
    checkArray(1, 23);
  });

  it("array 16", () => {
    checkArray(1, 1 << 4);
  });

  it("array 32", () => {});

  it("nil", () => {
    match(null, bin("\xf6"));
  });

  it("false", () => {
    match(false, bin("\xf4"));
  });

  it("true", () => {
    match(true, bin("\xf5"));
  });

  it("0", () => {
    match(0, bin("\x00"));
  });

  it("127", () => {
    match(127, bin("\x18\x7f"));
  });

  it("128", () => {
    match(128, bin("\x18\x80"));
  });

  it("256", () => {
    match(256, bin("\x19\x01\x00"));
  });

  it("-1", () => {
    match(-1, bin("\x20"));
  });

  it("-33", () => {
    match(-33, bin("\x38\x20"));
  });

  it("-129", () => {
    match(-129, bin("\x38\x80"));
  });

  it("-257", () => {
    match(-257, bin("\x39\x01\x00"));
  });

  it("{1=>1}", () => {
    const obj = hash([[1, 1]]);
    match(obj, bin("\xA1\x01\x01"));
  });

  it("1.0", () => {
    match(new Number(1.0), bin("\xF9\x3c\x00"));
  });

  it("NaN", () => {
    match(NaN, bin("\xF9\x7e\x00"));
  });

  it("[]", () => {
    match([], bin("\x80"));
  });

  it("[0, 1, ..., 14]", () => {
    const obj = Array.from({ length: 15 }, (_, i) => i);
    match(obj, bin("\x8f\x00\x01\x02\x03\x04\x05\x06\x07\x08\x09\x0a\x0b\x0c\x0d\x0e"));
  });

  it("[0, 1, ..., 15]", () => {
    const obj = Array.from({ length: 16 }, (_, i) => i);
    match(obj, bin("\x90\x00\x01\x02\x03\x04\x05\x06\x07\x08\x09\x0a\x0b\x0c\x0d\x0e\x0f"));
  });

  it("[0, 1, ..., 22]", () => {
    const obj = Array.from({ length: 23 }, (_, i) => i);
    match(
      obj,
      bin(
        "\x97\x00\x01\x02\x03\x04\x05\x06\x07\x08\x09\x0a\x0b\x0c\x0d\x0e\x0f\x10\x11\x12\x13\x14\x15\x16",
      ),
    );
  });

  it("[0, 1, ..., 23]", () => {
    const obj = Array.from({ length: 24 }, (_, i) => i);
    match(
      obj,
      bin(
        "\x98\x18\x00\x01\x02\x03\x04\x05\x06\x07\x08\x09\x0a\x0b\x0c\x0d\x0e\x0f\x10\x11\x12\x13\x14\x15\x16\x17",
      ),
    );
  });

  it("{}", () => {
    const obj = {};
    match(obj, bin("\xA0"));
  });

  it("very simple bignums", () => {
    expect(CBOR.decode(bin("\xc2\x40"))).toBe(0);
    expect(CBOR.decode(bin("\xc2\x41\x00"))).toBe(0);
    expect(CBOR.decode(bin("\xc2\x41a"))).toBe(97);
    expect(CBOR.decode(bin("\xc2\x42aa"))).toBe(24929);
    expect(CBOR.decode(bin("\xc3\x40"))).toBe(~0);
    expect(CBOR.decode(bin("\xc3\x41\x00"))).toBe(~0);
    expect(CBOR.decode(bin("\xc3\x41a"))).toBe(~97);
    expect(CBOR.decode(bin("\xc3\x42aa"))).toBe(~24929);
  });

  it("0x982173487123985791827359872948752345", () => {
    checkBn(0x982173487123985791827359872948752345n, 0xc2);
    checkBn(-0x982173487123985791827359872948752345n, 0xc3);
    checkBn(0x9821734871239857918273598729487523n, 0xc2);
    checkBn(0x98217348712398579182735987294875n, 0xc2);
    checkBn(0x982173487123985791827359872948n, 0xc2);
    checkBn(0x9821734871239857918273598729n, 0xc2);
    checkBn(0x98217348712398579182735987n, 0xc2);
    check(20, 0x982173487123985791827359872948752345n);
    check(20, -0x982173487123985791827359872948752345n);
    check(19, 0x9821734871239857918273598729487523n);
    check(18, 0x98217348712398579182735987294875n);
    check(18, -0x98217348712398579182735987294875n);
    check(17, 0x982173487123985791827359872948n);
    check(16, 0x9821734871239857918273598729n);
    check(15, 0x98217348712398579182735987n);
    check(15, 0x9821734871239857918273598n);
    check(16, [0x9821734871239857918273598n]);
    check(39, 0x982173487123985791827359872948752345982173487123985791827359872948752345n);
    check(3005, 256n ** 3000n + 4711n);
  });

  it("fixnum/bignum switch", () => {
    expect(CBOR.encode(CBOR.decode(bin("\xc2\x40")))).toEqual(bin("\x00"));
    expect(CBOR.encode(CBOR.decode(bin("\xc2\x41\x00")))).toEqual(bin("\x00"));
    expect(CBOR.encode(CBOR.decode(bin("\xc2\x41a")))).toEqual(bin("\x18a"));
    expect(CBOR.encode(CBOR.decode(bin("\xc2\x42aa")))).toEqual(bin("\x19aa"));
    expect(CBOR.encode(CBOR.decode(bin("\xc2\x43aaa")))).toEqual(bin("\x1A\x00aaa"));
    expect(CBOR.encode(CBOR.decode(bin("\xc2\x44aaaa")))).toEqual(bin("\x1Aaaaa"));
    expect(CBOR.encode(CBOR.decode(bin("\xc2\x45aaaaa")))).toEqual(bin("\x1b\x00\x00\x00aaaaa"));
    expect(CBOR.encode(CBOR.decode(bin("\xc2\x46aaaaaa")))).toEqual(bin("\x1b\x00\x00aaaaaa"));
    expect(CBOR.encode(CBOR.decode(bin("\xc2\x47aaaaaaa")))).toEqual(bin("\x1b\x00aaaaaaa"));
    expect(CBOR.encode(CBOR.decode(bin("\xc2\x48aaaaaaaa")))).toEqual(bin("\x1baaaaaaaa"));
    expect(CBOR.encode(CBOR.decode(bin("\xc2\x49\x00aaaaaaaa")))).toEqual(bin("\x1baaaaaaaa"));
    expect(CBOR.encode(CBOR.decode(bin("\xc2\x49aaaaaaaaa")))).toEqual(bin("\xC2Iaaaaaaaaa"));
    expect(CBOR.encode(CBOR.decode(bin("\xc2\x4a\x00aaaaaaaaa")))).toEqual(bin("\xC2Iaaaaaaaaa"));
    expect(CBOR.encode(CBOR.decode(bin("\xc2\x4aaaaaaaaaaa")))).toEqual(bin("\xC2Jaaaaaaaaaa"));
    expect(CBOR.encode(CBOR.decode(bin("\xc2\x4b\x00aaaaaaaaaa")))).toEqual(bin("\xC2Jaaaaaaaaaa"));
    expect(CBOR.encode(CBOR.decode(bin("\xc2\x4baaaaaaaaaaa")))).toEqual(bin("\xC2Kaaaaaaaaaaa"));
    expect(CBOR.encode(CBOR.decode(bin("\xc2\x4c\x00aaaaaaaaaaa")))).toEqual(
      bin("\xC2Kaaaaaaaaaaa"),
    );
    expect(CBOR.encode(CBOR.decode(bin("\xc2\x4caaaaaaaaaaaa")))).toEqual(bin("\xC2Laaaaaaaaaaaa"));
    expect(CBOR.encode(CBOR.decode(bin("\xc2\x4d\x00aaaaaaaaaaaa")))).toEqual(
      bin("\xC2Laaaaaaaaaaaa"),
    );
    expect(CBOR.encode(CBOR.decode(bin("\xc2\x4daaaaaaaaaaaaa")))).toEqual(
      bin("\xC2Maaaaaaaaaaaaa"),
    );
  });

  it("a-non-ascii", () => {
    match("abc", bin("cabc"));
  });

  it("a", () => {
    match("a", bin("aa"));
    check(2, "a");
    checkDecode(bin("aa"), "a");
  });

  it("a.b", () => {
    match(bin("a"), bin("Aa"));
    check(2, bin("a"));
    checkDecode(bin("Aa"), bin("a"));
  });

  it("[_ ]", () => {
    checkDecode(bin("\x9f\xff"), []);
  });

  it("[_ 1]", () => {
    checkDecode(bin("\x9f\x01\xff"), [1]);
  });

  it("{_ }", () => {
    checkDecode(bin("\xbf\xff"), {});
  });

  it("{_ 1 => 2}", () => {
    checkDecode(bin("\xbf\x01\x02\xff"), hash([[1, 2]]));
  });

  it("{_ 1 => BREAK}", () => {
    expect(() => {
      checkDecode(bin("\xbf\x01\xff"), hash([[1, 2]]));
    }).toThrow(MessagePack.MalformedFormatError);
  });

  it("{_ 'a' => [_ 1]}", () => {
    checkDecode(bin("\xbf\x61a\x9f\x01\xff\xff"), { a: [1] });
  });

  it("{_ 'a' => [_ 1], 'b' => [2, 3]}", () => {
    checkDecode(bin("\xbf\x61a\x9f\x01\xff\x61b\x82\x02\x03\xff"), { a: [1], b: [2, 3] });
  });

  it("{_ 'a' => {_ 'b' => 1}}", () => {
    checkDecode(bin("\xbf\x61a\xbf\x61b\x01\xff\xff"), { a: { b: 1 } });
  });

  it("{_ 'a' => {_ }}", () => {
    checkDecode(bin("\xbf\x61a\xbf\xff\xff"), { a: {} });
  });

  it("{_ 'a' => {_ NO BREAK}", () => {
    expect(() => {
      checkDecode(bin("\xbf\x61a\xbf\xff"), { a: {} });
    }).toThrow(EOFError);
  });

  it("{_ 'a' => {} NO BREAK", () => {
    expect(() => {
      checkDecode(bin("\xbf\x61a\xa0"), { a: {} });
    }).toThrow(EOFError);
  });

  it("{_ 'a' => {_ 'b' => 1}, 'b' => {'c' => 2}}", () => {
    checkDecode(bin("\xbf\x61a\xbf\x61b\x01\xff\x61b\xa1\x61c\x02\xff"), {
      a: { b: 1 },
      b: { c: 2 },
    });
  });

  it("[_ {_ 'a' => 1}]", () => {
    checkDecode(bin("\x9f\xbf\x61a\x01\xff\xff"), [{ a: 1 }]);
  });

  it("{_ 'files' => [{_ 'name' => 'foo'}]}", () => {
    checkDecode(bin("\xbf\x65files\x81\xbf\x64name\x63foo\xff\xff"), { files: [{ name: "foo" }] });
  });

  it("deeply nested indefinite containers", () => {
    checkDecode(bin("\xbf\x61a\xbf\x61b\x9f\xbf\x61c\x01\xff\xff\xff\xff"), {
      a: { b: [{ c: 1 }] },
    });
  });

  it("(_ a b)", () => {
    checkDecode(bin("\x7f\xff"), "");
    checkDecode(bin("\x5f\xff"), bin(""));
    checkDecode(bin("\x7faa\xff"), "a");
    checkDecode(bin("\x5fAa\xff"), bin("a"));
    checkDecode(bin("\x7faabbb\xff"), "abb");
    checkDecode(bin("\x5fAaBbb\xff"), bin("abb"));
    expect(() => {
      checkDecode(bin("\x7faaBbb\xff"), "abb");
    }).toThrow(MessagePack.MalformedFormatError);
    expect(() => {
      checkDecode(bin("\x7fAa\xff"), "a");
    }).toThrow(MessagePack.MalformedFormatError);
    expect(() => {
      checkDecode(bin("\x5fAabbb\xff"), bin("abb"));
    }).toThrow(MessagePack.MalformedFormatError);
    expect(() => {
      checkDecode(bin("\x5faa\xff"), bin("a"));
    }).toThrow(MessagePack.MalformedFormatError);
  });

  it("(_ not-a-string)", () => {
    expect(() => {
      checkDecode(bin("\x5f\x00\xff"), bin(""));
    }).toThrow(MessagePack.MalformedFormatError);
  });

  it("bare break", () => {
    expect(() => {
      checkDecode(bin("\xff"), bin(""));
    }).toThrow(MessagePack.MalformedFormatError);
    expect(() => {
      checkDecode(bin("\x82\xff\x00\x00"), bin(""));
    }).toThrow(MessagePack.MalformedFormatError);
    expect(() => {
      checkDecode(bin("\x82\x9f\xff\xff"), bin(""));
    }).toThrow(MessagePack.MalformedFormatError);
  });

  it("Tagged", () => {
    expect(() => {
      check(10, new CBOR.Tagged("foo" as never, 2));
    }).toThrow(TypeError);
    check(2, new CBOR.Tagged(10, 2));
    check(4, new CBOR.Tagged(0xbeef, 2));
    check(6, new CBOR.Tagged(0xdeadbeef, 2));
    check(10, new CBOR.Tagged(0xdeadbeefdeadbeefn, 2));
    expect(() => {
      check(10, new CBOR.Tagged(0x1deadbeefdeadbeefn, 2));
    }).toThrow(RangeError);
  });

  it("Time", () => {
    checkDecode(bin("\xc1\x19\x12\x67"), Time.at(4711));
    check(6, Time.at(Math.floor(Date.now() / 1000)));
  });

  it("URI", () => {
    checkDecode(
      bin("\xd8\x20\x78\x13http://www.ietf.org"),
      new CBOR.Tagged(32, "http://www.ietf.org"),
    );

    checkDecode(bin("\xd8\x20\x78\x13http://www.ietf.org"), URI.parse("http://www.ietf.org"), {
      reconstructFromTags: [CBOR.TAG_URI],
    });
    expect(() => {
      checkDecode(bin("\xd8\x20\x78\x13h``p://www.ietf.org"), URI.parse("http://www.ietf.org"), {
        reconstructFromTags: [CBOR.TAG_URI],
      });
    }).toThrow(URI.InvalidURIError);
    checkDecode(bin("\xd8\x20\x78\x13http://www.ietf.org"), URI.parse("http://www.ietf.org"), {
      reconstructFromTags: hash([[CBOR.TAG_URI, true]]),
    });
    checkDecode(
      bin("\xd8\x20\x78\x13http://www.ietf.org"),
      new CBOR.Tagged(32, "http://www.ietf.org"),
      { reconstructFromTags: hash([[4711, true]]) },
    );
    checkDecode(
      bin("\xd8\x20\x78\x13http://www.ietf.org"),
      new CBOR.Tagged(32, "http://www.ietf.org"),
      { reconstructFromTags: 4711 as never },
    );
  });

  it("regexp", () => {
    checkDecode(bin("\xd8\x23\x63foo"), new CBOR.Tagged(35, "foo"));

    checkDecode(bin("\xd8\x23\x63foo"), /foo/, { reconstructFromTags: [CBOR.TAG_REGEXP] });
    expect(() => {
      checkDecode(bin("\xd8\x23\x63*oo"), /foo/, { reconstructFromTags: [CBOR.TAG_REGEXP] });
    }).toThrow(RegexpError);
    check(14, rbRegInitStr("(?-mix:foo)"), { reconstructFromTags: [CBOR.TAG_REGEXP] });
    check(6, /foo/, { reconstructFromTags: [CBOR.TAG_REGEXP] });
  });

  it("Unknown simple 0", () => {
    checkDecode(bin("\xf3"), new CBOR.Simple(19));
    check(1, new CBOR.Simple(0));
  });

  it("Unknown tag 0", () => {
    checkDecode(bin("\xc0\x00"), new CBOR.Tagged(0, 0));
    check(11, new CBOR.Tagged(4711, "Frotzel"));
  });

  it("Keys as Symbols", () => {
    const a = hash([[Symbol.for("a"), 1]]);
    expect(rbEqual(CBOR.decode(CBOR.encode(a), ":keysAsSymbols"), a)).toBe(true);
    expect(CBOR.decode(CBOR.encode(a))).toEqual({ a: 1 });
    expect(() => {
      CBOR.decode(bin("\x00"), ":foobar" as never);
    }).toThrow(ArgumentError);
  });

  it("CBOR.decode symbolize_keys", () => {
    const symbolizedHash = hash([
      [Symbol.for("a"), "b"],
      [Symbol.for("c"), "d"],
    ]);
    expect(
      rbEqual(CBOR.decode(CBOR.encode(symbolizedHash), { symbolizeKeys: true }), symbolizedHash),
    ).toBe(true);
  });

  it("Unpacker#read symbolize_keys", () => {
    const unpacker = new CBOR.Unpacker({ symbolizeKeys: true });
    const symbolizedHash = hash([
      [Symbol.for("a"), "b"],
      [Symbol.for("c"), "d"],
    ]);
    expect(rbEqual(unpacker.feed(CBOR.encode(symbolizedHash)).read(), symbolizedHash)).toBe(true);
  });

  it("handle outrageous sizes 1", () => {
    expect(() => CBOR.decode(bin("\xa1"))).toThrow(EOFError);
    expect(() => CBOR.decode(bin("\xba\xff\xff\xff\xff"))).toThrow(EOFError);
    expect(() => CBOR.decode(bin("\xbb\xff\xff\xff\xff\xff\xff\xff\xff"))).toThrow(EOFError);
    expect(() => CBOR.decode(bin("\xbb\x01\x01\x01\x01\x01\x01\x01\x01"))).toThrow(EOFError);
    expect(() => CBOR.decode(bin("\xbb\x00\x00\x01\x01\x01\x01\x01\x01"))).toThrow(EOFError);
    expect(() => CBOR.decode(bin("\x81"))).toThrow(EOFError);
    expect(() => CBOR.decode(bin("\x9a\xff\xff\xff\xff"))).toThrow(EOFError);
  });
  it("handle outrageous sizes 2", () => {
    expect(() => CBOR.decode(bin("\x9b\xff\xff\xff\xff\xff\xff\xff\xff"))).toThrow(EOFError);
  });
  it("handle outrageous sizes 3", () => {
    expect(() => CBOR.decode(bin("\x9b\x01\x01\x01\x01\x01\x01\x01\x01"))).toThrow(EOFError);
  });
  it("handle outrageous sizes 4", () => {
    expect(() => CBOR.decode(bin("\x9b\x00\x00\x01\x01\x01\x01\x01\x01"))).toThrow(EOFError);
    expect(() => CBOR.decode(bin("\x61"))).toThrow(EOFError);
    expect(() => CBOR.decode(bin("\x7a\xff\xff\xff\xff"))).toThrow(EOFError);
  });
  it("handle outrageous sizes 5", () => {
    expect(() => CBOR.decode(bin("\x7b\xff\xff\xff\xff\xff\xff\xff\xff"))).toThrow(EOFError);
  });
  it("handle outrageous sizes 6", () => {
    expect(() => CBOR.decode(bin("\x7b\x01\x01\x01\x01\x01\x01\x01\x01"))).toThrow(EOFError);
  });
  it("handle outrageous sizes 7", () => {
    expect(() => CBOR.decode(bin("\x7b\x00\x00\x01\x01\x01\x01\x01\x01"))).toThrow(EOFError);
    expect(() => CBOR.decode(bin("\x41"))).toThrow(EOFError);
    expect(() => CBOR.decode(bin("\x5a\xff\xff\xff\xff"))).toThrow(EOFError);
  });
  it("handle outrageous sizes 8", () => {
    expect(() => CBOR.decode(bin("\x5b\xff\xff\xff\xff\xff\xff\xff\xff"))).toThrow(EOFError);
  });
  it("handle outrageous sizes 9", () => {
    expect(() => CBOR.decode(bin("\x5b\x01\x01\x01\x01\x01\x01\x01\x01"))).toThrow(EOFError);
  });
  it("handle outrageous sizes 10", () => {
    expect(() => CBOR.decode(bin("\x5b\x00\x00\x01\x01\x01\x01\x01\x01"))).toThrow(EOFError);
  });

  function check(len: number, obj: unknown, opts: UnpackerOptions | null = null) {
    const raw = rbFSend(obj, "toCbor") as Uint8Array;
    expect(raw.length).toBe(len);
    const obj2 = opts != null ? MessagePack.unpack(raw, opts) : MessagePack.unpack(raw);
    expect(rbEqual(obj2, obj)).toBe(true);
    expect(obj2 instanceof Uint8Array).toBe(obj instanceof Uint8Array);
  }

  function checkRaw(overhead: number, num: number) {
    check(num + overhead, " ".repeat(num));
  }

  function checkArray(overhead: number, num: number) {
    check(num + overhead, new Array(num).fill(null));
  }

  function checkBn(bn: bigint, tag: number) {
    const bnb = bignumToBytes(bn < 0 ? ~bn : bn);
    const bnbs = bnb.length;
    match(bn, bin(`${String.fromCharCode(tag)}${String.fromCharCode(bnbs + 0x40)}${bnb}`));
  }

  function match(obj: unknown, buf: Uint8Array) {
    const raw = rbFSend(obj, "toCbor");
    expect(raw).toEqual(buf);
  }

  function checkDecode(c: Uint8Array, obj: unknown, opts: UnpackerOptions | null = null) {
    const obj2 = opts != null ? MessagePack.unpack(c, opts) : MessagePack.unpack(c);
    expect(rbEqual(obj2, obj)).toBe(true);
    expect(obj2 instanceof Uint8Array).toBe(obj instanceof Uint8Array);
  }
});
