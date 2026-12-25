import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { EvalHelpers } from "@blazetrails/state-machines/eval-helpers";

describe("EvalHelpersProcWithBlockTest", () => {
  let object: any;
  let proc: any;

  beforeEach(() => {
    object = {};
    proc = (_obj: any, block: any) => block();
  });

  it("should call method on object with block", () => {
    expect(EvalHelpers.evaluateMethod(object, proc, [1, 2, 3], () => true)).toBeTruthy();
  });
});
