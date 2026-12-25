import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";
import { BlacklistMatcher } from "@blazetrails/state-machines/matcher";

describe("BranchWithOnMatcherRequirementTest", () => {
  let object: any;
  let branch: any;

  beforeEach(() => {
    object = {};
    branch = new Branch({ on: new BlacklistMatcher(["ignite", "park"]) });
  });

  it("should match if included", async () => {
    expect(await branch.matches(object, { on: "shift_up" })).toBeTruthy();
  });

  it("should not match if not included", async () => {
    expect(await branch.matches(object, { on: "ignite" })).toBeFalsy();
  });
});
