import { describe, expect, it } from "vitest";
import { complex } from "@blazetrails/ruby-compat/complex";
import { EOFError } from "@blazetrails/ruby-compat/eof-error";
import { IPAddr } from "@blazetrails/ruby-compat/ipaddr";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { ZeroDivisionError, rational } from "@blazetrails/ruby-compat/rational";
import { Struct } from "@blazetrails/ruby-compat/struct";

import { MessagePack } from "../../lib/message-pack.js";
import { Extensions, MissingClassError } from "../../lib/message-pack/extensions.js";
import { Factory } from "@blazetrails/msgpack";
import { Entry } from "../../lib/cache/entry.js";
import { HashWithIndifferentAccess } from "../../lib/hash-with-indifferent-access.js";

describe("MessagePackExtensionsTest", () => {
  const readRational = (numerator: number, denominator?: number) => {
    const factory = new Factory();
    const packer = factory.packer();
    packer.write(numerator);
    if (denominator !== undefined) packer.write(denominator);
    return Extensions.readRational(factory.unpacker().feed(packer.toStr()));
  };

  it("normalizes the sign of a decoded Rational onto the numerator", () => {
    expect(readRational(1, -2)).toEqual({ numerator: -1n, denominator: 2n });
    expect(readRational(-1, -2)).toEqual({ numerator: 1n, denominator: 2n });
  });

  it("reduces a decoded Rational", () => {
    expect(readRational(2, 4)).toEqual({ numerator: 1n, denominator: 2n });
  });

  it("raises on a zero denominator", () => {
    expect(() => readRational(1, 0)).toThrow(ZeroDivisionError);
  });

  it("reads a zero numerator without a denominator", () => {
    expect(readRational(0)).toEqual({ numerator: 0n, denominator: 1n });
  });

  const dump = (value: unknown) => {
    const factory = new Factory();
    Extensions.install(factory);
    const packer = factory.packer();
    packer.write(value);
    return packer.toStr();
  };
  const load = (dumped: Uint8Array) => {
    const factory = new Factory();
    Extensions.install(factory);
    return factory.unpacker().feed(dumped).read();
  };

  it("round-trips a Rational whose numerator is past Number.MAX_SAFE_INTEGER", () => {
    const wide = rational(12345678901234567891n, 1000);
    expect([...dump(wide)]).toEqual([
      199, 12, 3, 207, 171, 84, 169, 140, 235, 31, 10, 211, 205, 3, 232,
    ]);
    expect(load(dump(wide))).toEqual({ numerator: 12345678901234567891n, denominator: 1000n });
  });

  it("dumps Rational bytes identical to real Rails MessagePack", () => {
    expect([...dump(rational(1, 3))]).toEqual([213, 3, 1, 3]);
    expect([...dump(rational(2, 6))]).toEqual([213, 3, 1, 3]);
    expect([...dump(rational(0, 1))]).toEqual([212, 3, 0]);
    expect([...dump(rational(3, -4))]).toEqual([213, 3, 253, 4]);
  });

  it("dumps Complex bytes identical to real Rails MessagePack", () => {
    expect([...dump(complex(1, -1))]).toEqual([213, 4, 1, 255]);
    expect([...dump(complex(1, 0))]).toEqual([213, 4, 1, 0]);
    const nested = complex(1.5, rational(1, 2));
    expect([...dump(nested)]).toEqual([199, 13, 4, 203, 63, 248, 0, 0, 0, 0, 0, 0, 213, 3, 1, 2]);
    expect(load(dump(nested))).toEqual(nested);
  });

  it("raises EOFError on a truncated payload", () => {
    for (const bytes of [
      [0x92, 0x01],
      [0xcf, 0x01],
      [0xd3, 0x01],
      [0xcb, 0x01],
      [0xa5, 0x61],
      [],
    ]) {
      expect(() => load(Buffer.from(bytes))).toThrow(EOFError);
      expect(() => load(Buffer.from(bytes))).toThrow("end of buffer reached");
    }
  });

  it("packs a nested HashWithIndifferentAccess through the type-17 handler again", () => {
    const factory = new Factory();
    Extensions.install(factory);
    const hwia = new HashWithIndifferentAccess({ a: { b: 1 } });
    const packer = factory.packer();
    packer.write(hwia);
    const dumped = packer.toStr();
    const nested = factory.packer();
    nested.write(new HashWithIndifferentAccess({ b: 1 }));
    expect([...dumped].join(",")).toContain([...nested.toStr()].join(","));
    const result = factory.unpacker().feed(dumped).read() as HashWithIndifferentAccess;
    expect(result).toBeInstanceOf(HashWithIndifferentAccess);
    expect(result.get("a")).toBeInstanceOf(HashWithIndifferentAccess);
  });

  it("load_class raises MissingClassError when the missing name is the whole name", () => {
    expect(() => Extensions.loadClass("LoadClassAbsent")).toThrow(MissingClassError);
    expect(() => Extensions.loadClass("LoadClassAbsent")).toThrow("Missing class: LoadClassAbsent");
  });

  it("load_class re-raises the NameError when a namespace of the path is missing", () => {
    let error: unknown;
    try {
      Extensions.loadClass("LoadClassAbsent::Nested");
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(NameError);
    expect(error).not.toBeInstanceOf(MissingClassError);
  });

  it("raises NoMethodError for a recursive ext with no payload, whose unpacker is a String", () => {
    for (const type of [3, 4, 5, 6, 7, 8, 10, 11, 12, 14, 17, 18]) {
      expect(() => load(Uint8Array.of(0xc7, 0, type)), `ext ${type}`).toThrow(
        new NoMethodError("undefined method 'read' for an instance of String"),
      );
    }
  });

  it("packs a HashWithIndifferentAccess in insertion order", () => {
    const hwia = new HashWithIndifferentAccess();
    hwia.set("b", 1);
    hwia.set("1", 2);
    expect([...dump(hwia)]).toEqual([199, 7, 17, 130, 161, 98, 1, 161, 49, 2]);
  });

  it("packs a cache entry's whole expires_at as a float 64", () => {
    const entry = new Entry("v", { expiresAt: 1_700_000_000 });
    expect(MessagePack.CacheSerializer.dump(entry.pack()).slice(-9)).toEqual(
      Uint8Array.of(0xcb, 0x41, 0xd9, 0x54, 0xfc, 0x40, 0, 0, 0),
    );
  });

  it("names and inspects an object it cannot serialize", () => {
    const unserializable = (object: unknown) => () => Extensions.raiseUnserializable(object);
    expect(unserializable(new IPAddr.Error("bad"))).toThrow(
      "Unsupported type IPAddr::Error for object #<IPAddr::Error: bad>",
    );
    expect(unserializable([1, "a"])).toThrow('Unsupported type Array for object [1, "a"]');
    class Pair extends Struct.new("a", "b") {}
    expect(unserializable(new Pair(1, "x"))).toThrow(
      'Unsupported type Pair for object #<struct Pair a=1, b="x">',
    );
  });

  it("raises Ruby's errors for a payload of the wrong types", () => {
    const cases: [number[], string][] = [
      [[0xd4, 0x0c, 0x01], "value must be enumerable"],
      [[0xd5, 0x0c, 0xa1, 0x61], "value must be enumerable"],
      [[0xc7, 0x03, 0x0a, 0x01, 0x01, 0x01], "wrong argument type Integer (must respond to :each)"],
      [[0xc7, 0x05, 0x0b, 0x01, 0xa1, 0x61, 0xc2, 0xc0], "bad value for range"],
      [[0xd4, 0x06, 0xc0], "invalid jd (not numeric)"],
    ];
    for (const [bytes, message] of cases) {
      expect(() => load(Uint8Array.from(bytes)), message).toThrow(message);
    }
  });

  it("takes a Duration of 128 for the signature, as Integer == Duration does", () => {
    const signed = [0xc7, 0x0a, 0x0a, 0xcb, 0x40, 0x60, 0, 0, 0, 0, 0, 0, 0x90];
    expect(() => MessagePack.load(Uint8Array.from(signed))).toThrow(EOFError);
    expect(MessagePack.load(Uint8Array.from([...signed, 0x01]))).toBe(1);
  });
});
