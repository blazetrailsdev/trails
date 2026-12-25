import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { EvalHelpers } from "@blazetrails/state-machines/eval-helpers";

describe("EvalHelpersSymbolWithBlockTest", () => {
  let object: any;

  beforeEach(() => {
    object = {};
    object.callback = async function (this: any, block?: any) {
      return await block();
    };
  });

  it("should call method on object with block", () => {
    expect(EvalHelpers.evaluateMethod(object, "callback", [], () => true)).toBeTruthy();
  });
});
