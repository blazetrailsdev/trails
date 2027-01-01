import { describe, expect, it } from "vitest";
import { Concurrent } from "../../lib/index.js";

describe("Concurrent::AtomicFixnum", () => {
  it("update stores and answers the block's value", () => {
    const fixnum = new Concurrent.AtomicFixnum(1);
    expect(fixnum.update((value) => value + 1.5)).toBe(2.5);
    expect(fixnum.value).toBe(2.5);
  });
});
