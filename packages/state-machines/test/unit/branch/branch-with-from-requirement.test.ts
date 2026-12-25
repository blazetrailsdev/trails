import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";
import { WhitelistMatcher } from "@blazetrails/state-machines/matcher";

describe("BranchWithFromRequirementTest", () => {
  let object: any;
  let branch: any;

  beforeEach(() => {
    object = {};
    branch = new Branch({ from: "parked" });
  });

  it("should use a whitelist matcher", () => {
    expect(branch.stateRequirements[0].from).toBeInstanceOf(WhitelistMatcher);
  });

  it("should match if not specified", async () => {
    expect(await branch.matches(object, { to: "idling" })).toBeTruthy();
  });

  it("should match if included", async () => {
    expect(await branch.matches(object, { from: "parked" })).toBeTruthy();
  });

  it("should not match if not included", async () => {
    expect(await branch.matches(object, { from: "idling" })).toBeFalsy();
  });

  it("should not match if nil", async () => {
    expect(await branch.matches(object, { from: null })).toBeFalsy();
  });

  it("should ignore to", async () => {
    expect(await branch.matches(object, { from: "parked", to: "idling" })).toBeTruthy();
  });

  it("should ignore on", async () => {
    expect(await branch.matches(object, { from: "parked", on: "ignite" })).toBeTruthy();
  });

  it("should be included in known states", () => {
    expect(branch.knownStates).toEqual(["parked"]);
  });

  it("should include requirement in match", async () => {
    const match: any = await branch.match(object, { from: "parked" });
    expect(match.from).toEqualRuby(branch.stateRequirements[0].from);
  });
});
