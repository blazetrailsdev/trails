import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { EvalHelpers } from "@blazetrails/state-machines/eval-helpers";

describe("EvalHelpersProcTest", () => {
  let object: any;
  let proc: any;

  beforeEach(() => {
    object = {};
    proc = (obj: any) => obj;
  });

  it("should call proc with object as argument", () => {
    expect(EvalHelpers.evaluateMethod(object, proc, [1, 2, 3])).toEqualRuby(object);
  });
});
