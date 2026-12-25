import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";
import { BlacklistMatcher } from "@blazetrails/state-machines/matcher";

describe("BranchWithExceptOnRequirementTest", () => {
  let object: any;
  let branch: any;

  beforeEach(() => {
    object = {};
    branch = new Branch({ exceptOn: "ignite" });
  });

  it("should use a blacklist matcher", () => {
    expect(branch.eventRequirement).toBeInstanceOf(BlacklistMatcher);
  });

  it("should match if not included", async () => {
    expect(await branch.matches(object, { on: "park" })).toBeTruthy();
  });

  it("should not match if included", async () => {
    expect(await branch.matches(object, { on: "ignite" })).toBeFalsy();
  });

  it("should match if nil", async () => {
    expect(await branch.matches(object, { on: null })).toBeTruthy();
  });

  it("should ignore to", async () => {
    expect(await branch.matches(object, { on: "park", to: "idling" })).toBeTruthy();
  });

  it("should ignore from", async () => {
    expect(await branch.matches(object, { on: "park", from: "parked" })).toBeTruthy();
  });

  it("should not be included in known states", () => {
    expect(branch.knownStates).toHaveLength(0);
  });
});
