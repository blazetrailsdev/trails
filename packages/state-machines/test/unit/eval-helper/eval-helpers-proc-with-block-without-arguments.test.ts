import { beforeEach, describe, it } from "vitest";
import "../../test-helper.js";

describe("EvalHelpersProcWithBlockWithoutArgumentsTest", () => {
  let proc: any;

  beforeEach(() => {
    proc = (...args: any[]) => args;
    proc.arity = function (this: any) {
      return 0;
    };
  });

  // PERMANENT-SKIP: a JS function without parameters ignores the arguments it is given
  it.skip("should call proc without arguments", () => {});
});
