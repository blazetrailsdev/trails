import { describe, expect, it } from "vitest";
import {
  ArgumentError,
  EOFError,
  Hash,
  NoMethodError,
  RangeError,
  rbFSend,
  rbModName,
  StringIO,
  TypeError,
} from "@blazetrails/ruby-compat";
import { Range } from "@blazetrails/ruby-compat/range";
import { Time } from "@blazetrails/date";
import { InvalidURIError, URI } from "@blazetrails/ruby-compat/uri";
import { CBOR } from "../lib/index.js";

const bytes = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));
const hex = (string: Uint8Array | null) =>
  Array.from(string!, (b) => b.toString(16).padStart(2, "0")).join("");
const encode = (obj: unknown) => hex(CBOR.encode(obj));

function unpackerFor(string: string) {
  const unpacker = new CBOR.Unpacker();
  unpacker.feed(bytes(string));
  return unpacker;
}

describe("CBOR.encode", () => {
  it("encodes bytes and text as different types", () => {
    expect(encode("é")).toBe("62c3a9");
    expect(encode(bytes("c3a9"))).toBe("42c3a9");
  });

  it("encodes a Map, a Hash and a plain object as a map", () => {
    expect(encode(new Map<unknown, unknown>([[1, -7]]))).toBe("a10126");
    expect(encode({ 1: 2 })).toBe("a1613102");
    const h = new Hash<unknown, unknown>();
    h.set(Symbol.for("a"), 1);
    expect(encode(h)).toBe("a1616101");
  });

  it("encodes integers on both sides of the safe range", () => {
    expect(encode(Number.MAX_SAFE_INTEGER)).toBe("1b001fffffffffffff");
    expect(encode(Number.MIN_SAFE_INTEGER)).toBe("3b001ffffffffffffe");
    expect(encode(2n ** 64n)).toBe("c249010000000000000000");
    expect(encode(-(2n ** 64n) - 1n)).toBe("c349010000000000000000");
  });

  it("round-trips the NaN payloads the gem does", () => {
    for (const nan of ["f97e00", "f97e01", "f9fe00", "fa7fc00001", "fb7ff8000000000001"]) {
      expect(encode(CBOR.decode(bytes(nan)))).toBe(nan);
    }
  });

  it("encodes Time, URI and Regexp by their tags", () => {
    expect(encode(Time.at(1.9))).toBe("c101");
    expect(encode(Time.at(-1.5))).toBe("c121");
    expect(encode(URI.parse("http://a"))).toBe("d82068687474703a2f2f61");
    expect(encode(/a\/b/i)).toBe("d82363612f62");
    expect(hex(rbFSend(/a/, "toCbor") as Uint8Array)).toBe("d8236161");
  });

  it("converts a tag and a simple value as NUM2ULONG and FIX2LONG do", () => {
    expect(encode(new CBOR.Simple(20))).toBe("f4");
    expect(encode(new CBOR.Simple(255))).toBe("f8ff");
    expect(encode(new CBOR.Tagged(-1, 1))).toBe("dbffffffffffffffff01");
    expect(encode(new CBOR.Tagged(-(2n ** 63n), 1))).toBe("db800000000000000001");
    expect(() => encode(new CBOR.Tagged(-(2n ** 63n) - 1n, 1))).toThrow(
      new RangeError("bignum out of range of unsigned long"),
    );
    expect(() => encode(new CBOR.Tagged(2n ** 64n, 1))).toThrow(
      new RangeError("bignum too big to convert into `unsigned long'"),
    );
    expect(() => encode(new CBOR.Tagged(null as never, 1))).toThrow(
      new TypeError("no implicit conversion of nil into Integer"),
    );
  });

  it("converts a header's count as NUM2UINT does", () => {
    const header = (n: unknown) => hex(new CBOR.Packer().writeArrayHeader(n as number).toString());
    expect(header(-1)).toBe("9affffffff");
    for (const [n, message] of [
      [2n ** 64n, "bignum too big to convert into `unsigned long'"],
      [2n ** 63n, "integer 9223372036854775808 too big to convert to `unsigned int'"],
      [-(2n ** 63n) - 1n, "bignum out of range of unsigned long"],
    ] as const) {
      expect(() => header(n)).toThrow(new RangeError(message));
    }
  });

  it("writes to an io and answers nil", () => {
    const io = new StringIO(new Uint8Array(0));
    expect(CBOR.encode([1], io)).toBe(null);
    expect(hex(io.string())).toBe("8101");
  });

  it("raises NoMethodError for an object with no to_cbor", () => {
    expect(() => CBOR.encode(new (class Foo {})())).toThrow(NoMethodError);
  });
});

describe("CBOR.decode", () => {
  it("keeps the type of a map key", () => {
    const decoded = CBOR.decode(bytes("a20101613102")) as Hash<unknown, unknown>;
    expect([...decoded]).toEqual([
      [1, 1],
      ["1", 2],
    ]);
    const proto = CBOR.decode(bytes("a1695f5f70726f746f5f5f01")) as Hash<unknown, unknown>;
    expect(proto).toBeInstanceOf(Hash);
    expect([...proto]).toEqual([["__proto__", 1]]);
  });

  it("keeps the last of a repeated key", () => {
    expect(CBOR.decode(bytes("a2616101616102"))).toEqual({ a: 2 });
  });

  it("raises for bytes after the object, from an io too", () => {
    expect(() => CBOR.decode(bytes("0102"))).toThrow(
      new CBOR.MalformedFormatError("extra bytes follow after a deserialized object"),
    );
    expect(() => CBOR.decode(new StringIO(bytes("0102")))).toThrow(CBOR.MalformedFormatError);
  });

  it("joins the chunks of a text string before it reads them as UTF-8", () => {
    expect(CBOR.decode(bytes("7f61c361a9ff"))).toBe("é");
    expect(CBOR.decode(bytes("7f7f6161ff6162ff"))).toBe("ab");
  });

  it("raises at once for a length no io holds", () => {
    expect(() => CBOR.decode(new StringIO(bytes("5b133f7c1e788b62b006")))).toThrow(
      new EOFError("end of file reached"),
    );
    expect(() => CBOR.decode(new StringIO(bytes("5bffffffffffffffff0102")))).toThrow(ArgumentError);
    expect(() => CBOR.decode(bytes("bb8000000000000000"))).toThrow(EOFError);
  });

  it("raises for every reserved additional information", () => {
    for (const byte of ["1c", "3d", "5e", "7c", "9d", "be", "dc", "df", "fc", "1f", "3f"]) {
      expect(() => CBOR.decode(bytes(byte))).toThrow(new CBOR.MalformedFormatError("invalid byte"));
    }
  });

  it("nests 128 deep and no deeper", () => {
    expect(() => CBOR.decode(bytes("81".repeat(128) + "01"))).not.toThrow();
    expect(() => CBOR.decode(bytes("81".repeat(129) + "01"))).toThrow(
      new CBOR.StackError("stack level too deep"),
    );
  });

  it("reads the tags to reconstruct from anything that answers include?", () => {
    const uri = bytes("d82068687474703a2f2f61");
    expect(CBOR.decode(uri)).toEqual(new CBOR.Tagged(32, "http://a"));
    for (const tags of [
      [32],
      new Set([32]),
      new Map([[32, true]]),
      { 32: true },
      new Range(32, 35),
    ]) {
      expect(String(CBOR.decode(uri, { reconstructFromTags: tags }))).toBe("http://a");
    }
  });

  it("symbolizes only text keys that arrive whole", () => {
    const decoded = CBOR.decode(bytes("a261610141620c"), { symbolizeKeys: true }) as Hash<
      unknown,
      unknown
    >;
    expect([...decoded]).toEqual([
      [Symbol.for("a"), 1],
      [bytes("62"), 12],
    ]);
    expect(CBOR.decode(bytes("a17f6161ff01"), { symbolizeKeys: true })).toEqual({ a: 1 });
  });

  it("keeps the encoded order of a map that has a key other than a string", () => {
    const decoded = CBOR.decode(bytes("a36162016131020304")) as Hash<unknown, unknown>;
    expect([...decoded]).toEqual([
      ["b", 1],
      ["1", 2],
      [3, 4],
    ]);
  });

  it("raises InvalidURIError for a URI that is not text", () => {
    expect(() => CBOR.decode(bytes("d82005"), { reconstructFromTags: [32] })).toThrow(
      InvalidURIError,
    );
  });

  it("does not share memory with its input", () => {
    const input = Buffer.from("43010203", "hex");
    const decoded = CBOR.decode(input) as Uint8Array;
    input.fill(0);
    expect(hex(decoded)).toBe("010203");
  });
});

describe("CBOR::Unpacker", () => {
  it("skips an indefinite-length container to its break", () => {
    for (const container of [
      "9f01ff",
      "bf0102ff",
      "829f01ffbf01617aff",
      "7f6161ff",
      "c19f9fffff",
      "7f7f6161ffff",
      "bfbf0102ff03ff",
    ]) {
      const unpacker = unpackerFor(container + "02");
      expect(unpacker.skip()).toBe(null);
      expect(unpacker.read()).toBe(2);
    }
  });

  it("raises for a break skipped inside a definite container", () => {
    expect(() => unpackerFor("82ff0000").skip()).toThrow(CBOR.MalformedFormatError);
    expect(() => unpackerFor("9bffffffffffffffffff").skip()).toThrow(CBOR.MalformedFormatError);
  });

  it("raises on skip where read raises", () => {
    for (const container of ["bf01ff", "7f01ff", "7f4101ff", "5f6161ff", "7f9f01ffff", "ff"]) {
      expect(() => unpackerFor(container).read()).toThrow(CBOR.MalformedFormatError);
      expect(() => unpackerFor(container).skip()).toThrow(CBOR.MalformedFormatError);
    }
  });

  it("does not consume the nil skip_nil answers for", () => {
    const unpacker = unpackerFor("f601");
    expect(unpacker.skipNil()).toBe(true);
    expect(unpacker.read()).toBe(null);
    expect(unpacker.read()).toBe(1);
  });

  it("reads a header past 32 bits", () => {
    expect(unpackerFor("9b0000000100000000").readArrayHeader()).toBe(2 ** 32);
  });

  it("reads on where each stopped for want of bytes", () => {
    const unpacker = unpackerFor("8219");
    const objects: unknown[] = [];
    unpacker.each((obj) => objects.push(obj));
    unpacker.feedEach(bytes("010002"), (obj) => objects.push(obj));
    expect(objects).toEqual([[256, 2]]);
  });

  it("reads each object of an io and stops at its end", () => {
    expect([...new CBOR.Unpacker(new StringIO(bytes("0102"))).each()]).toEqual([1, 2]);
  });
});

describe("CBOR", () => {
  it("names its classes as the gem does", () => {
    expect(rbModName(CBOR.Tagged)).toBe("CBOR::Tagged");
    expect(rbModName(CBOR.MalformedFormatError)).toBe("CBOR::MalformedFormatError");
    expect(CBOR.VERSION).toBe("0.6.2.2");
  });

  it("checks its options as the gem does", () => {
    expect(() => CBOR.decode(bytes("01"), 5 as never)).toThrow(
      new ArgumentError("expected Hash but found Integer."),
    );
    expect(() => new CBOR.Packer(new StringIO(), 5)).toThrow(
      new ArgumentError("expected Hash but found StringIO."),
    );
  });
});

describe("CBOR text of every length", () => {
  it("encodes and decodes ASCII and other text across chunks and as pieces", () => {
    for (const char of ["a", "\u007f", "\u0080", "\u00e9", "\u20ac", "\u{1f600}"]) {
      for (const length of [0, 1, 23, 24, 63, 64, 65, 255, 256, 4090, 4097]) {
        const text = "a".repeat(length) + char;
        const utf8 = new TextEncoder().encode(text);
        const values = Array.from({ length: 80 }, () => text);
        const encoded = CBOR.encode(values);
        expect(CBOR.decode(encoded)).toEqual(values);
        expect(hex(encoded).endsWith(hex(utf8))).toBe(true);
        const io = new StringIO(new Uint8Array(0));
        CBOR.dump(values, io);
        expect(hex(io.string())).toBe(hex(encoded));
      }
    }
    expect(CBOR.decode(bytes("7f6161" + "62c3a9" + "6162" + "ff"))).toBe("aéb");
    expect(CBOR.decode(bytes("7f61c361a9ff"))).toBe("é");
  });
});

describe("CBOR::Buffer with a negative count", () => {
  const abc = () => {
    const buffer = new CBOR.Buffer();
    buffer.write("abc");
    return buffer;
  };
  const defg = (options = {}) => new CBOR.Buffer(new StringIO("defg".repeat(400)), options);

  it("reads and skips all there is", () => {
    const read = abc();
    expect(hex(read.read(-1))).toBe("616263");
    expect(read.isEmpty()).toBe(true);
    const skip = abc();
    expect(skip.skip(-5)).toBe(3);
    expect(skip.isEmpty()).toBe(true);
  });

  it("raises EOFError from read_all and skip_all, and keeps the bytes", () => {
    const buffer = abc();
    expect(() => buffer.readAll(-1)).toThrow(new EOFError("end of buffer reached"));
    expect(() => buffer.skipAll(-1)).toThrow(new EOFError("end of buffer reached"));
    expect(hex(buffer.toString())).toBe("616263");
  });

  it("hands an io the count less what was buffered", () => {
    for (const method of ["read", "skip"] as const) {
      expect(() => defg()[method](-1)).toThrow(new ArgumentError("negative length -1 given"));
      const buffer = defg({ ioBufferSize: 1024 });
      buffer.readAll(1);
      expect(() => buffer[method](-1)).toThrow(new ArgumentError("negative length -1024 given"));
      expect(buffer.size()).toBe(0);
    }
    for (const method of ["readAll", "skipAll"] as const) {
      const buffer = defg();
      expect(() => buffer[method](-1)).toThrow(EOFError);
      expect(buffer.size()).toBe(1600);
    }
  });

  it("reads a negative option as an unsigned long", () => {
    expect(() => defg({ ioBufferSize: -1 }).read()).toThrow(
      new ArgumentError("negative length -1 given"),
    );
    expect(hex(defg({ readReferenceThreshold: -1 }).readAll(2))).toBe("6465");
    const buffer = defg({ ioBufferSize: 1024 });
    buffer.readAll(1);
    expect(buffer.size()).toBe(1023);
    expect(buffer.skip(1100)).toBe(1100);
    expect(buffer.size()).toBe(0);
    expect(() => defg({ ioBufferSize: 2 ** 64 })).toThrow(RangeError);
  });
});

describe("CBOR::Buffer#to_a", () => {
  it("answers copies", () => {
    const buffer = new CBOR.Buffer();
    buffer.write("abc");
    buffer.toA()[0].fill(0);
    expect(hex(buffer.toString())).toBe("616263");
  });
});

describe("to_cbor", () => {
  it("encodes a Map as it does a Hash", () => {
    expect(hex(rbFSend(new Map([[1, 2]]), "toCbor") as Uint8Array)).toBe("a10102");
    const packer = new CBOR.Packer();
    expect(rbFSend(new Map([[1, 2]]), "toCbor", packer)).toBe(packer);
    expect(hex(packer.toString())).toBe("a10102");
  });
});

describe("CBOR::Buffer#flush", () => {
  it("drops each chunk as the io takes it", () => {
    const written: number[] = [];
    const io = {
      write(s: Uint8Array) {
        if (written.length === 1) throw new Error("full");
        written.push(s.length);
      },
    };
    const buffer = new CBOR.Buffer();
    buffer.write("a".repeat(600 * 1024));
    buffer.write("b".repeat(700 * 1024));
    expect(() => buffer.writeTo(io)).toThrow("full");
    expect(written).toEqual([600 * 1024]);
    expect(buffer.size()).toBe(700 * 1024);
  });
});
