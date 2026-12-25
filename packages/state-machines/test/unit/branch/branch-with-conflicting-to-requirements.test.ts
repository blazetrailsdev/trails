import { describe, expect, it } from "vitest";
import "../../test-helper.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Branch } from "@blazetrails/state-machines/branch";
import { assertRaises } from "../../support/assertions.js";

describe("BranchWithConflictingToRequirementsTest", () => {
  it("should raise an exception", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      new Branch({ to: "idling", exceptTo: "idling" });
    });
    expect(exception.message).toEqual("Conflicting keys: to, exceptTo");
  });
});
