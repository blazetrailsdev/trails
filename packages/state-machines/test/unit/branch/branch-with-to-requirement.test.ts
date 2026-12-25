import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";
import { WhitelistMatcher } from "@blazetrails/state-machines/matcher";

describe("BranchWithToRequirementTest", () => {
  let object: any;
  let branch: any;

  beforeEach(() => {
    object = {};
    branch = new Branch({ to: "idling" });
  });

  it("should use a whitelist matcher", () => {
    expect(branch.stateRequirements[0].to).toBeInstanceOf(WhitelistMatcher);
  });

  it("should match if not specified", async () => {
    expect(await branch.matches(object, { from: "parked" })).toBeTruthy();
  });

  it("should match if included", async () => {
    expect(await branch.matches(object, { to: "idling" })).toBeTruthy();
  });

  it("should not match if not included", async () => {
    expect(await branch.matches(object, { to: "parked" })).toBeFalsy();
  });

  it("should not match if nil", async () => {
    expect(await branch.matches(object, { to: null })).toBeFalsy();
  });

  it("should ignore from", async () => {
    expect(await branch.matches(object, { to: "idling", from: "parked" })).toBeTruthy();
  });

  it("should ignore on", async () => {
    expect(await branch.matches(object, { to: "idling", on: "ignite" })).toBeTruthy();
  });

  it("should be included in known states", () => {
    expect(branch.knownStates).toEqual(["idling"]);
  });

  it("should include requirement in match", async () => {
    const match: any = await branch.match(object, { to: "idling" });
    expect(match.to).toEqualRuby(branch.stateRequirements[0].to);
  });
});
