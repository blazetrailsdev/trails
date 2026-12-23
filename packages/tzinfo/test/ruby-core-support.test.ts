import { describe, expect, it } from "vitest";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { TZInfo } from "../lib/index.js";
import type { RubyCoreSupport } from "../lib/ruby-core-support.js";

describe("TCRubyCoreSupport", () => {
  it("untaint returns object", () => {
    const o = {};
    const support = constGet(TZInfo, "RubyCoreSupport") as typeof RubyCoreSupport;
    expect(support.untaint(o)).toBe(o);
  });

  // PERMANENT-SKIP: upstream — Object#taint is a no-op or undefined (test_utils.rb:524-534)
  it.skip("untaint untaints object", () => {});
});
