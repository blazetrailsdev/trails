import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { EvalHelpers } from "@blazetrails/state-machines/eval-helpers";

describe("EvalHelpersSymbolWithArgumentsTest", () => {
  let object: any;

  beforeEach(() => {
    object = {};
    object.callback = function (this: any, ...args: any[]) {
      return args;
    };
  });

  it("should call method with all arguments", () => {
    expect(EvalHelpers.evaluateMethod(object, "callback", [1, 2, 3])).toEqual([1, 2, 3]);
  });
});
