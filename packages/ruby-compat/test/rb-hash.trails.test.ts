import { describe, it, expect } from "vitest";
import { BigDecimal } from "../lib/big-decimal.js";
import { except, Hash } from "../lib/hash.js";
import { IPAddr } from "../lib/ipaddr.js";
import { BN } from "../lib/openssl-bn.js";
import { OpenSSL } from "../lib/openssl.js";
import { Range } from "../lib/range.js";
import { rbEql } from "../lib/rb-equal.js";
import { rbHash } from "../lib/rb-hash.js";
import { Set } from "../lib/set.js";
import { URI } from "../lib/uri.js";

describe("rbHash", () => {
  it("hashes a Uint8Array by its bytes, as rbEqual compares it", () => {
    expect(rbHash(new Uint8Array([1, 2]))).toBe(rbHash(new Uint8Array([1, 2])));
    expect(rbHash(new Uint8Array([1, 2]))).not.toBe(rbHash(new Uint8Array([2, 1])));
  });

  it("hashes an ancestor-less Hash by its pairs, as rbEqual compares it", () => {
    const hash = Object.assign(Object.create(null) as Record<string, number>, { count: 5 });

    expect(rbHash(hash)).toBe(rbHash({ count: 5 }));
    expect(rbHash(except({ count: 5, if: "admin" }, "if"))).toBe(rbHash({ count: 5 }));
  });

  it("hashes a RegExp by source and flags, as rb_reg_hash does", () => {
    expect(rbHash(/[^/.?]+/)).toBe(rbHash(new RegExp("[^/.?]+")));
    expect(rbHash(/a/i)).not.toBe(rbHash(/a/));
  });

  it("hashes a boxed Float by its value, apart from the Integer rbEql tells it from", () => {
    expect(rbHash(new Number(1))).toBe(rbHash(new Number(1)));
    expect(rbHash(new Number(1))).not.toBe(rbHash(1));
    expect(rbHash(new Number(1.5))).toBe(rbHash(1.5));
    expect(rbHash(new Number(-0))).toBe(rbHash(new Number(0)));

    expect(new Set<unknown>([new Number(1), new Number(1), 1]).size).toBe(2);
    const hash = new Hash<unknown, string>();
    hash.set(new Number(1), "float");
    hash.set(1, "integer");
    expect([hash.get(new Number(1)), hash.get(1), hash.size]).toEqual(["float", "integer", 2]);
  });

  it("hashes an object that defines == and no hash by its identity", () => {
    class Plain {
      equals(): boolean {
        return true;
      }
    }
    class Named extends Plain {
      override toString(): string {
        return "named";
      }
    }
    for (const klass of [Plain, Named]) {
      const object = new klass();

      expect(rbHash(object)).toBe(rbHash(object));
      expect(rbHash(object)).not.toBe(rbHash(new klass()));
    }
  });

  it("hashes a String subclass and a Temporal value by value", () => {
    class Password extends String {
      equals(other: unknown): boolean {
        return String(this) === other;
      }
    }

    expect(rbHash(new Password("a"))).toBe(rbHash("a"));
    expect(rbHash(Temporal.PlainDate.from("2027-01-02"))).toBe(
      rbHash(Temporal.PlainDate.from("2027-01-02")),
    );
    expect(rbHash(Temporal.PlainDate.from("2027-01-02"))).not.toBe(
      rbHash(Temporal.PlainDate.from("2027-01-03")),
    );
  });

  it("hashes each core class whose Ruby hash is by value by its value", () => {
    const pairs: [() => object, () => object][] = [
      [() => new BigDecimal("1.0"), () => new BigDecimal("1.5")],
      [() => new BN(5), () => new BN(6)],
      [() => new IPAddr("10.0.0.0/8"), () => new IPAddr("10.0.0.0/16")],
      [() => OpenSSL.X509.Name.parse("/CN=foo bar"), () => OpenSSL.X509.Name.parse("/CN=foo")],
      [() => new Range(1, 2), () => new Range(1, 2, true)],
      [() => new Set([1, 2]), () => new Set([1])],
      [() => URI.parse("http://a.test/b"), () => URI.parse("http://a.test/c")],
    ];
    for (const [value, other] of pairs) {
      expect(rbHash(value())).toBe(rbHash(value()));
      expect(rbHash(value())).not.toBe(rbHash(other()));
      expect(rbEql(value(), value())).toBe(true);
      expect(rbEql(value(), other())).toBe(false);
    }
    expect(rbHash(new Set([1, 2]))).toBe(rbHash(new Set([2, 1])));
    expect(rbHash(new BN(-5))).toBe(rbHash(new BN(5)));
    expect(rbEql(new BN(-5), new BN(5))).toBe(false);
  });

  it("answers X509_NAME_hash for an OpenSSL::X509::Name", () => {
    const name = new OpenSSL.X509.Name([
      ["CN", "Foo  Bar "],
      ["O", "\u00dcmla"],
      ["DC", "x"],
    ]);

    expect(name.hash()).toBe(3095123699);
    expect(OpenSSL.X509.Name.parse("").hash()).toBe(4003674586);
  });
});
