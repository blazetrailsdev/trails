import { describe, expect, it } from "vitest";
import { assertIncludes, assertNotIncludes } from "../../lib/testing/assertions.js";

describe("assertIncludes", () => {
  it("follows a custom message with its own", () => {
    expect(() => assertIncludes(["a"], "b", "no b")).toThrow(
      'no b.\nExpected ["a"] to include "b".',
    );
    expect(() => assertNotIncludes(["a"], "a", "an a")).toThrow(
      'an a.\nExpected ["a"] to not include "a".',
    );
  });
});
