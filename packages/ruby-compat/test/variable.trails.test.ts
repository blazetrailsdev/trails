import { describe, expect, it } from "vitest";

describe("variable.ts module evaluation", () => {
  it("loads when dir and include are imported concurrently", async () => {
    const [, include] = await Promise.all([import("../lib/dir.js"), import("../lib/include.js")]);
    const { TopLevel } = await import("../lib/object.js");
    expect(include.Kernel).toBeDefined();
    expect(TopLevel.Object).toBe(Object);
  });
});
