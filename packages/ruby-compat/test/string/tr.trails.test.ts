import { describe, expect, it } from "vitest";
import { trTrans } from "../../lib/string/tr.js";

describe("trTrans", () => {
  it("translates identically when a (src, repl) pair repeats", () => {
    for (let i = 0; i < 3; i++) {
      expect(trTrans("hello", "a-y", "b-z", false)).toBe("ifmmp");
      expect(trTrans("hello", "^l", "*", false)).toBe("**ll*");
      expect(trTrans("aabbcc", "a-c", "x", true)).toBe("x");
      expect(trTrans("hello", "el", "ip", false)).toBe("hippo");
    }
  });

  it("raises an invalid range on every call, not only the first", () => {
    for (let i = 0; i < 2; i++) {
      expect(() => trTrans("x", "z-a", "b", false)).toThrow('invalid range "z-a"');
    }
  });

  it("translates a string with and without surrogates alike", () => {
    expect(trTrans("a\u{1F600}bca", "a-b", "xy", false)).toBe("x\u{1F600}ycx");
    expect(trTrans("a\u00E9\u{1F600}a", "a\u00E9", "\u{1F601}z", false)).toBe(
      "\u{1F601}z\u{1F600}\u{1F601}",
    );
    expect(trTrans("a\u00E9a", "a\u00E9", "\u{1F601}z", false)).toBe("\u{1F601}z\u{1F601}");
    expect(trTrans("hello", "a", "b", false)).toBe("hello");
  });
});
