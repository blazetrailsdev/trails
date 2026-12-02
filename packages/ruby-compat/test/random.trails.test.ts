import { describe, expect, it } from "vitest";

import { Random } from "../lib/random.js";

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

describe("Random", () => {
  it("bytes reads the Mersenne Twister a small seed initializes", () => {
    expect(hex(new Random(42).bytes(10))).toBe("66dce15fb33deacb5c03");
    const random = new Random(0);
    expect(random.bytes(0)).toHaveLength(0);
    expect(hex(random.bytes(5))).toBe("ac0a7f8c2f");
  });

  it("bytes reads the generator a multi-word seed initializes", () => {
    expect(hex(new Random(2 ** 40 + 5).bytes(7))).toBe("24111f813cf754");
    expect(hex(new Random(2n ** 32n).bytes(4))).toBe("cd072cd8");
  });

  it("seeds a negative seed by its absolute value", () => {
    expect(hex(new Random(-3).bytes(4))).toBe("6a17018d");
  });

  it("seed answers the seed it was given", () => {
    expect(new Random(42).seed).toBe(42);
  });

  it("draws a seed from the random device when none is given", () => {
    const a = new Random();
    const b = new Random();
    expect(typeof a.seed).toBe("bigint");
    expect(a.seed).not.toBe(b.seed);
    expect(hex(a.bytes(16))).not.toBe(hex(b.bytes(16)));
  });
});
