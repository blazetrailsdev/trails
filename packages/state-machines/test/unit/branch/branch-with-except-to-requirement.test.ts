import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";
import { BlacklistMatcher } from "@blazetrails/state-machines/matcher";

describe("BranchWithExceptToRequirementTest", () => {
  let object: any;
  let branch: any;

  beforeEach(() => {
    object = {};
    branch = new Branch({ exceptTo: "idling" });
  });

  it("should use a blacklist matcher", () => {
    expect(branch.stateRequirements[0].to).toBeInstanceOf(BlacklistMatcher);
  });

  it("should match if not included", async () => {
    expect(await branch.matches(object, { to: "parked" })).toBeTruthy();
  });

  it("should not match if included", async () => {
    expect(await branch.matches(object, { to: "idling" })).toBeFalsy();
  });

  it("should match if nil", async () => {
    expect(await branch.matches(object, { to: null })).toBeTruthy();
  });

  it("should ignore from", async () => {
    expect(await branch.matches(object, { to: "parked", from: "idling" })).toBeTruthy();
  });

  it("should ignore on", async () => {
    expect(await branch.matches(object, { to: "parked", on: "ignite" })).toBeTruthy();
  });

  it("should be included in known states", () => {
    expect(branch.knownStates).toEqual(["idling"]);
  });
});
