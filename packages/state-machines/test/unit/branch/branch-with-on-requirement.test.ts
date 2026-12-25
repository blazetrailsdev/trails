import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";
import { WhitelistMatcher } from "@blazetrails/state-machines/matcher";

describe("BranchWithOnRequirementTest", () => {
  let object: any;
  let branch: any;

  beforeEach(() => {
    object = {};
    branch = new Branch({ on: "ignite" });
  });

  it("should use a whitelist matcher", () => {
    expect(branch.eventRequirement).toBeInstanceOf(WhitelistMatcher);
  });

  it("should match if not specified", async () => {
    expect(await branch.matches(object, { from: "parked" })).toBeTruthy();
  });

  it("should match if included", async () => {
    expect(await branch.matches(object, { on: "ignite" })).toBeTruthy();
  });

  it("should not match if not included", async () => {
    expect(await branch.matches(object, { on: "park" })).toBeFalsy();
  });

  it("should not match if nil", async () => {
    expect(await branch.matches(object, { on: null })).toBeFalsy();
  });

  it("should ignore to", async () => {
    expect(await branch.matches(object, { on: "ignite", to: "parked" })).toBeTruthy();
  });

  it("should ignore from", async () => {
    expect(await branch.matches(object, { on: "ignite", from: "parked" })).toBeTruthy();
  });

  it("should not be included in known states", () => {
    expect(branch.knownStates).toHaveLength(0);
  });

  it("should include requirement in match", async () => {
    const match: any = await branch.match(object, { on: "ignite" });
    expect(match.on).toEqualRuby(branch.eventRequirement);
  });
});
