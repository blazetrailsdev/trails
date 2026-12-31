import { describe, expect, it } from "vitest";
import { COSE } from "../../lib/index.js";

describe("COSE", () => {
  it("has a version number", () => {
    expect(COSE.VERSION).not.toBeNull();
  });
});
