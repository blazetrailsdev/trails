import { describe, expect, it } from "vitest";
import "../../test-helper.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Branch } from "@blazetrails/state-machines/branch";
import { assertRaises } from "../../support/assertions.js";

describe("BranchWithConflictingFromRequirementsTest", () => {
  it("should raise an exception", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      new Branch({ from: "parked", exceptFrom: "parked" });
    });
    expect(exception.message).toEqual("Conflicting keys: from, exceptFrom");
  });
});
