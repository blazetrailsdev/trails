import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import { EvalHelpers } from "@blazetrails/state-machines/eval-helpers";

describe("EvalHelpersSymbolMethodMissingTest", () => {
  let object: any;

  beforeEach(() => {
    object = {};
    object.methodMissing = function (this: any, symbol: any, ...args: any[]) {
      return rbFSend(this, `methodMissing${symbol[0].toUpperCase()}${symbol.slice(1)}`, ...args);
    };
    object.methodMissingCallback = function (this: any, ...args: any[]) {
      return args;
    };
  });

  it("should call dynamic method with all arguments", () => {
    expect(EvalHelpers.evaluateMethod(object, "callback", [1, 2, 3])).toEqual([1, 2, 3]);
  });
});
