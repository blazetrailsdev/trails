import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { EvalHelpers } from "@blazetrails/state-machines/eval-helpers";
import { assertRaises } from "../../support/assertions.js";

describe("EvalHelpersTest", () => {
  let object: any;

  beforeEach(() => {
    object = {};
  });

  it("should raise exception if method is not symbol string or proc", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      // @ts-expect-error invalid on purpose
      EvalHelpers.evaluateMethod(object, 1);
    });
    expect(exception.message).toMatch(/Methods must/);
  });
});
