import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";
import { BlacklistMatcher } from "@blazetrails/state-machines/matcher";

describe("BranchWithExceptFromRequirementTest", () => {
  let object: any;
  let branch: any;

  beforeEach(() => {
    object = {};
    branch = new Branch({ exceptFrom: "parked" });
  });

  it("should use a blacklist matcher", () => {
    expect(branch.stateRequirements[0].from).toBeInstanceOf(BlacklistMatcher);
  });

  it("should match if not included", async () => {
    expect(await branch.matches(object, { from: "idling" })).toBeTruthy();
  });

  it("should not match if included", async () => {
    expect(await branch.matches(object, { from: "parked" })).toBeFalsy();
  });

  it("should match if nil", async () => {
    expect(await branch.matches(object, { from: null })).toBeTruthy();
  });

  it("should ignore to", async () => {
    expect(await branch.matches(object, { from: "idling", to: "parked" })).toBeTruthy();
  });

  it("should ignore on", async () => {
    expect(await branch.matches(object, { from: "idling", on: "ignite" })).toBeTruthy();
  });

  it("should be included in known states", () => {
    expect(branch.knownStates).toEqual(["parked"]);
  });
});
