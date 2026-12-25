import { describe, expect, it } from "vitest";
import "../../test-helper.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Branch } from "@blazetrails/state-machines/branch";
import { AllMatcher } from "@blazetrails/state-machines/matcher";
import { assertRaises } from "../../support/assertions.js";

describe("BranchWithExceptToMatcherRequirementTest", () => {
  it("should raise an exception", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      new Branch({ exceptTo: AllMatcher.instance() });
    });
    expect(exception.message).toEqual(":exceptTo option cannot use matchers; use :to instead");
  });
});
