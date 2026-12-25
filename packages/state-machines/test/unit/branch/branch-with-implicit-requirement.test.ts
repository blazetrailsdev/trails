import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";
import { WhitelistMatcher } from "@blazetrails/state-machines/matcher";

describe("BranchWithImplicitRequirementTest", () => {
  let branch: any;

  beforeEach(() => {
    branch = new Branch({ parked: "idling", on: "ignite" });
  });

  it("should create an event requirement", () => {
    expect(branch.eventRequirement).toBeInstanceOf(WhitelistMatcher);
    expect(branch.eventRequirement.values).toEqual(["ignite"]);
  });

  it("should use a whitelist from matcher", () => {
    expect(branch.stateRequirements[0].from).toBeInstanceOf(WhitelistMatcher);
  });

  it("should use a whitelist to matcher", () => {
    expect(branch.stateRequirements[0].to).toBeInstanceOf(WhitelistMatcher);
  });
});
