import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { EvalHelpers } from "@blazetrails/state-machines/eval-helpers";

describe("EvalHelpersSymbolWithArgumentsAndBlockTest", () => {
  let object: any;

  beforeEach(() => {
    object = {};
    object.callback = function (this: any, ...args: any[]) {
      const block = typeof args.at(-1) === "function" ? args.pop() : undefined;
      return [...args, block()];
    };
  });

  it("should call method on object with all arguments and block", () => {
    expect(EvalHelpers.evaluateMethod(object, "callback", [1, 2, 3], () => true)).toEqual([
      1,
      2,
      3,
      true,
    ]);
  });
});
