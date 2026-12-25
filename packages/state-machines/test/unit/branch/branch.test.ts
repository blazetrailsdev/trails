import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises } from "../../support/assertions.js";

describe("BranchTest", () => {
  let branch: any;

  beforeEach(() => {
    branch = new Branch({ from: "parked", to: "idling" });
  });

  it("should not raise exception if implicit option specified", () => {
    new Branch({ invalid: "valid" });
  });

  it("should not have an if condition", () => {
    expect(branch.ifCondition).toBeNull();
  });

  it("should not have an unless condition", () => {
    expect(branch.unlessCondition).toBeNull();
  });

  it("should have a state requirement", () => {
    expect(branch.stateRequirements.length).toEqual(1);
  });

  it("should raise an exception if invalid match option specified", async () => {
    const exception: any = await assertRaises(ArgumentError, async () => {
      await branch.match({}, { invalid: true });
    });
    expect(exception.message).toEqual(
      "Unknown key: :invalid. Valid keys are: :from, :to, :on, :guard",
    );
  });
});
