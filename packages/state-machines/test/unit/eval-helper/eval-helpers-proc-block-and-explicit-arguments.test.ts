import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { EvalHelpers } from "@blazetrails/state-machines/eval-helpers";

describe("EvalHelpersProcBlockAndExplicitArgumentsTest", () => {
  let object: any;
  let proc: any;

  beforeEach(() => {
    object = {};
    proc = (localObject: any, arg1: any, arg2: any, arg3: any, block: any) => [
      localObject,
      arg1,
      arg2,
      arg3,
      block,
    ];
  });

  it("should call method on object with all arguments and block", () => {
    const block: any = () => true;
    expect(EvalHelpers.evaluateMethod(object, proc, [1, 2, 3], block)).toEqualRuby([
      object,
      1,
      2,
      3,
      block,
    ]);
  });
});
