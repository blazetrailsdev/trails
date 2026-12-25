import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { EvalHelpers } from "@blazetrails/state-machines/eval-helpers";

describe("EvalHelpersProcWithBlockWithoutObjectTest", () => {
  let object: any;
  let proc: any;

  beforeEach(() => {
    object = {};
    proc = (block: any) => [block];
  });

  it("should call proc with block only", () => {
    const block: any = () => true;
    expect(EvalHelpers.evaluateMethod(object, proc, [1, 2, 3], block)).toEqualRuby([block]);
  });
});
