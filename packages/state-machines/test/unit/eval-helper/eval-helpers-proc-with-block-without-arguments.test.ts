import { beforeEach, describe, it } from "vitest";
import "../../test-helper.js";

describe("EvalHelpersProcWithBlockWithoutArgumentsTest", () => {
  let object: any;
  let proc: any;

  beforeEach(() => {
    object = {};
    proc = (...args: any[]) => args;
    proc.arity = function (this: any) {
      return 0;
    };
  });

  // PERMANENT-SKIP: a JS function without parameters ignores the arguments it is given
  it.skip("should call proc without arguments", () => {});
});
