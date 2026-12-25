import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";
import { BlacklistMatcher } from "@blazetrails/state-machines/matcher";

describe("BranchWithFromMatcherRequirementTest", () => {
  let object: any;
  let branch: any;

  beforeEach(() => {
    object = {};
    branch = new Branch({ from: new BlacklistMatcher(["idling", "parked"]) });
  });

  it("should match if included", async () => {
    expect(await branch.matches(object, { from: "first_gear" })).toBeTruthy();
  });

  it("should not match if not included", async () => {
    expect(await branch.matches(object, { from: "idling" })).toBeFalsy();
  });

  it("include values in known states", () => {
    expect(branch.knownStates).toEqual(["idling", "parked"]);
  });
});
