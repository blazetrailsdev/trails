import { describe, expect, it } from "vitest";
import "../../test-helper.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Branch } from "@blazetrails/state-machines/branch";
import { assertRaises } from "../../support/assertions.js";

describe("BranchWithConflictingOnRequirementsTest", () => {
  it("should raise an exception", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      new Branch({ on: "ignite", exceptOn: "ignite" });
    });
    expect(exception.message).toEqual("Conflicting keys: on, exceptOn");
  });
});
