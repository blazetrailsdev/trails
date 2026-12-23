import { describe, expect, it } from "vitest";
import { TZInfo } from "../lib/index.js";

describe("TCRubyCoreSupport", () => {
  it("untaint returns object", () => {
    const o = {};
    expect(TZInfo.RubyCoreSupport.untaint(o)).toBe(o);
  });

  // PERMANENT-SKIP: upstream — Object#taint is a no-op or undefined (test_utils.rb:524-534)
  it.skip("untaint untaints object", () => {});
});
