import { describe, expect, it } from "vitest";
import { TopLevel } from "../lib/top-level.js";
import { ArgumentError } from "../lib/argument-error.js";
import { RuntimeError } from "../lib/runtime-error.js";
import { TopLevel as ObjectTopLevel } from "../lib/object.js";

describe("TopLevel", () => {
  it("is the table object.ts re-exports", () => {
    expect(ObjectTopLevel).toBe(TopLevel);
  });

  it("holds ArgumentError and RuntimeError seated by their own modules", () => {
    expect(TopLevel.ArgumentError).toBe(ArgumentError);
    expect(TopLevel.RuntimeError).toBe(RuntimeError);
  });
});
