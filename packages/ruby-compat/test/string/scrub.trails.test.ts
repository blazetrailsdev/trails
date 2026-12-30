import { describe, expect, it } from "vitest";
import { scrub } from "../../lib/string/scrub.js";

describe("scrub", () => {
  it("returns a well-formed string without calling the block", () => {
    const block = (): string => "?";
    expect(scrub("h\u00e9llo \u{1f600}\n", null, block)).toBe("h\u00e9llo \u{1f600}\n");
  });

  it("replaces each invalid byte", () => {
    expect(scrub("h\udce9l")).toBe("h\ufffdl");
    expect(scrub("h\udce9l", "?")).toBe("h?l");
  });
});
