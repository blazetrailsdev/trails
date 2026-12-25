import { describe, expect, it } from "vitest";
import "../../test-helper.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Branch } from "@blazetrails/state-machines/branch";
import { AllMatcher } from "@blazetrails/state-machines/matcher";
import { assertRaises } from "../../support/assertions.js";

describe("BranchWithExceptOnMatcherRequirementTest", () => {
  it("should raise an exception", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      new Branch({ exceptOn: AllMatcher.instance() });
    });
    expect(exception.message).toEqual(":exceptOn option cannot use matchers; use :on instead");
  });
});
