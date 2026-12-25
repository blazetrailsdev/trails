import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { EvalHelpers } from "@blazetrails/state-machines/eval-helpers";

describe("EvalHelpersSymbolProtectedTest", () => {
  let object: any;

  beforeEach(() => {
    object = {};
    object.callback = function (this: any) {
      return true;
    };
  });

  it("should call method on object with no arguments", () => {
    expect(EvalHelpers.evaluateMethod(object, "callback", [1, 2, 3])).toBeTruthy();
  });
});
