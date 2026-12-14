import { describe, it, expect } from "vitest";
import { mbChars } from "../lib/core-ext/string/multibyte.js";
import { deprecator } from "../lib/deprecator.js";
import type { Chars } from "../lib/multibyte/chars.js";

describe("Chars#length", () => {
  it("counts characters as String#length does, not UTF-16 units", () => {
    const chars = deprecator().silence(() => mbChars("😀a"));
    expect((chars as Chars & { length: number }).length).toBe(2);
  });
});
