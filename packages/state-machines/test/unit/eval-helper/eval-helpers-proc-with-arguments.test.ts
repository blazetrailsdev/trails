import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { EvalHelpers } from "@blazetrails/state-machines/eval-helpers";

describe("EvalHelpersProcWithArgumentsTest", () => {
  let object: any;
  let proc: any;

  beforeEach(() => {
    object = {};
    proc = (...args: any[]) => args;
  });

  it("should call method with all arguments", () => {
    expect(EvalHelpers.evaluateMethod(object, proc, [1, 2, 3])).toEqualRuby([object, 1, 2, 3]);
  });
});
