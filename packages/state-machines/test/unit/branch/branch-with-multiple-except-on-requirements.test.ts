import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";

describe("BranchWithMultipleExceptOnRequirementsTest", () => {
  let object: any;
  let branch: any;

  beforeEach(() => {
    object = {};
    branch = new Branch({ exceptOn: ["ignite", "park"] });
  });

  it("should match if not included", async () => {
    expect(await branch.matches(object, { on: "shift_up" })).toBeTruthy();
  });

  it("should not match if included", async () => {
    expect(await branch.matches(object, { on: "ignite" })).toBeFalsy();
  });
});
