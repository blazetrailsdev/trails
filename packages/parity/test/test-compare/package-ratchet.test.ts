import { describe, expect, it } from "vitest";
import { unreceiptedSkips } from "../../lib/test-compare/package-ratchet.js";

describe("unreceiptedSkips", () => {
  it("reports a skip with no receipt above it", () => {
    expect(unreceiptedSkips(`describe("A", () => {\n  it.skip("a", () => {});\n});`)).toEqual([2]);
  });

  it("accepts a PERMANENT-SKIP or BLOCKED line directly above", () => {
    const text = [
      `  // PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose"`,
      `  it.skip("a", () => {});`,
      ``,
      `  // BLOCKED: some-open-story`,
      `  test.skip("b", () => {});`,
    ].join("\n");
    expect(unreceiptedSkips(text)).toEqual([]);
  });

  it("accepts a run of one-line skips under one receipt", () => {
    const text = [
      `  // BLOCKED: some-open-story`,
      `  it.skip("a", () => {});`,
      `  it.skip("b", () => {});`,
    ].join("\n");
    expect(unreceiptedSkips(text)).toEqual([]);
  });

  it("does not carry a receipt across a blank line or a story-less BLOCKED", () => {
    const text = [
      `  // PERMANENT-SKIP: reason`,
      `  it.skip("a", () => {});`,
      ``,
      `  it.skip("b", () => {});`,
      `  // BLOCKED:`,
      `  describe.skip("c", () => {});`,
    ].join("\n");
    expect(unreceiptedSkips(text)).toEqual([4, 6]);
  });
});
