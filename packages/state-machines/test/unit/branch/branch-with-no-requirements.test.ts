import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";
import { AllMatcher } from "@blazetrails/state-machines/matcher";

describe("BranchWithNoRequirementsTest", () => {
  let object: any;
  let branch: any;

  beforeEach(() => {
    object = {};
    branch = new Branch();
  });

  it("should use all matcher for event requirement", () => {
    expect(branch.eventRequirement).toEqualRuby(AllMatcher.instance());
  });

  it("should use all matcher for from state requirement", () => {
    expect(branch.stateRequirements[0].from).toEqualRuby(AllMatcher.instance());
  });

  it("should use all matcher for to state requirement", () => {
    expect(branch.stateRequirements[0].to).toEqualRuby(AllMatcher.instance());
  });

  it("should match empty query", async () => {
    expect(await branch.matches(object, {})).toBeTruthy();
  });

  it("should match non empty query", async () => {
    expect(
      await branch.matches(object, { to: "idling", from: "parked", on: "ignite" }),
    ).toBeTruthy();
  });

  it("should include all requirements in match", async () => {
    const match: any = await branch.match(object, {});
    expect(match.from).toEqualRuby(branch.stateRequirements[0].from);
    expect(match.to).toEqualRuby(branch.stateRequirements[0].to);
    expect(match.on).toEqualRuby(branch.eventRequirement);
  });
});
