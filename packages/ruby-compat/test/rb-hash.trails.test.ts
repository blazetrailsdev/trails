import { describe, it, expect } from "vitest";
import { except, Hash } from "../lib/hash.js";
import { rbHash } from "../lib/rb-hash.js";
import { Set } from "../lib/set.js";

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
});
