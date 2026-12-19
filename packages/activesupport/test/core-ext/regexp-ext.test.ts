import { describe, expect, it } from "vitest";
import { Regexp } from "../../lib/core-ext/regexp.js";

describe("RegexpExtAccessTests", () => {
  it("multiline", () => {
    expect(Regexp.isMultiline(/(?:)/s)).toEqual(true);
    expect(Regexp.isMultiline(/(?:)/)).toEqual(false);
    expect(Regexp.isMultiline(new RegExp("(?s:)"))).toEqual(false);
  });
});
